export type ZooImage = { url: string; credit: string }

type ChatEvent =
  | { type: "status"; who: string }
  | { type: "reply"; text: string; images: Record<string, ZooImage> }
  | { type: "error"; text: string }
  | { type: "ticket"; text: string } // the key stopped working: ask for a new one

/** Send a question to the zoo guide. The server answers with one JSON event per line. */
export async function askGuide(
  message: string,
  threadId: string,
  onEvent: (event: ChatEvent) => void
) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, thread_id: threadId }),
  })
  if (!response.ok || !response.body) {
    throw new Error(`Server answered ${response.status}`)
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ""
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += value
    const lines = buffer.split("\n")
    buffer = lines.pop() ?? ""
    for (const line of lines) {
      if (line) onEvent(JSON.parse(line) as ChatEvent)
    }
  }
}

/** Whether the server already has a working OpenAI key. */
export async function hasTicket(): Promise<boolean> {
  const response = await fetch("/api/ticket")
  if (!response.ok) throw new Error(`Server answered ${response.status}`)
  return ((await response.json()) as { admitted: boolean }).admitted
}

/** Hand the key to the server. Returns what's wrong with it, or null if it was accepted. */
export async function showTicket(key: string): Promise<string | null> {
  try {
    const response = await fetch("/api/ticket", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key }),
    })
    if (response.ok) return null
    const { detail } = (await response.json()) as { detail?: unknown }
    if (typeof detail === "string") return detail
  } catch {
    // the server is down or sent something unexpected
  }
  return "I can't reach the zoo right now. Check that server.py is running, then try again."
}
