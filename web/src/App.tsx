import { useEffect, useRef, useState } from "react"
import { ArrowUpIcon, PawPrintIcon, RotateCcwIcon } from "lucide-react"

import { Reply } from "@/components/reply"
import { TicketDialog } from "@/components/ticket-dialog"
import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { Marker, MarkerContent } from "@/components/ui/marker"
import { Message, MessageAvatar, MessageContent } from "@/components/ui/message"
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller"
import { askGuide, hasTicket, type ZooImage } from "@/lib/chat"

type ChatMessage = {
  id: string
  from: "visitor" | "guide"
  text: string
  images?: Record<string, ZooImage>
  error?: boolean
}

// Shown when a visitor opens the page. Edit it freely: it doesn't use the model.
const GREETING = `**Welcome to Alonzoo!** I'm Artemis, your guide, and I'm happy you're here.

Ask me about our animals, wildlife facts, photos or the gift shop.`

const SUGGESTIONS = [
  "Who are the lions at Alonzoo?",
  "Why are flamingos pink?",
  "Show me a photo of a red panda",
  "What can I buy for a baby?",
]

const newGreeting = (): ChatMessage => ({
  id: crypto.randomUUID(),
  from: "guide",
  text: GREETING,
})

export function App() {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [newGreeting()])
  const [threadId, setThreadId] = useState(() => crypto.randomUUID())
  const [draft, setDraft] = useState("")
  const [status, setStatus] = useState<string | null>(null) // null when idle
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const busy = status !== null

  // null while asking the server, so the pop-up doesn't flash when there's already a key
  const [admitted, setAdmitted] = useState<boolean | null>(null)
  const [ticketNotice, setTicketNotice] = useState<string | null>(null)

  useEffect(() => {
    hasTicket()
      .then(setAdmitted)
      .catch(() => setAdmitted(false)) // the pop-up explains it if the server is down
  }, [])

  const add = (message: Omit<ChatMessage, "id">) =>
    setMessages((all) => [...all, { ...message, id: crypto.randomUUID() }])

  async function ask(question: string) {
    const text = question.trim()
    if (!text || busy || !admitted) return

    add({ from: "visitor", text })
    setDraft("")
    setStatus("Artemis is thinking…")
    let answered = false
    try {
      await askGuide(text, threadId, (event) => {
        if (event.type === "status") {
          setStatus("Artemis is looking into it…")
          return
        }
        answered = true
        if (event.type === "ticket") {
          setTicketNotice(event.text)
          setAdmitted(false)
          setDraft(text) // keep the question, so it can be sent again
          return
        }
        add({
          from: "guide",
          text: event.text,
          images: event.type === "reply" ? event.images : undefined,
          error: event.type === "error",
        })
      })
      if (!answered) throw new Error("The connection closed early")
    } catch {
      add({
        from: "guide",
        text: "I can't reach the zoo right now. Check that server.py is running, then ask again.",
        error: true,
      })
    } finally {
      setStatus(null)
      inputRef.current?.focus()
    }
  }

  function startNewVisit() {
    setMessages([newGreeting()])
    setThreadId(crypto.randomUUID())
    setDraft("")
    inputRef.current?.focus()
  }

  // Artemis only says hello once the visitor has a ticket
  const visible = admitted || messages.length > 1 ? messages : []

  return (
    <div className="flex h-svh flex-col">
      <TicketDialog
        open={admitted === false}
        notice={ticketNotice}
        onAdmitted={() => {
          setTicketNotice(null)
          setAdmitted(true)
        }}
        onClosed={() => inputRef.current?.focus()}
      />
      <header className="border-b bg-white/75 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
          <h1 className="flex items-center gap-2 font-semibold">
            <PawPrintIcon className="size-5 text-primary" aria-hidden />
            Alonzoo
          </h1>
          <Button
            variant="ghost"
            size="sm"
            onClick={startNewVisit}
            disabled={busy || messages.length === 1}
          >
            <RotateCcwIcon /> New visit
          </Button>
        </div>
      </header>

      <main className="min-h-0 flex-1">
        <MessageScrollerProvider key={threadId}>
          <MessageScroller>
            <MessageScrollerViewport>
              <MessageScrollerContent className="mx-auto w-full max-w-3xl px-4 py-6">
                {visible.map((message) => (
                  <MessageScrollerItem
                    key={message.id}
                    messageId={message.id}
                    scrollAnchor={message.from === "visitor"}
                  >
                    {message.from === "visitor" ? (
                      <Message align="end">
                        <MessageContent>
                          <Bubble align="end" variant="visitor">
                            <BubbleContent className="whitespace-pre-wrap">
                              {message.text}
                            </BubbleContent>
                          </Bubble>
                        </MessageContent>
                      </Message>
                    ) : (
                      <Message>
                        <MessageAvatar className="size-8 self-start bg-primary text-primary-foreground">
                          <PawPrintIcon className="size-4" aria-hidden />
                        </MessageAvatar>
                        <MessageContent>
                          <Bubble
                            variant={message.error ? "destructive" : "guide"}
                          >
                            <BubbleContent
                              className={
                                message.error ? "bg-white!" : undefined
                              }
                            >
                              <Reply
                                text={message.text}
                                images={message.images ?? {}}
                              />
                            </BubbleContent>
                          </Bubble>
                        </MessageContent>
                      </Message>
                    )}
                  </MessageScrollerItem>
                ))}

                {visible.length === 1 && (
                  <MessageScrollerItem className="flex flex-wrap gap-2 pl-10">
                    {SUGGESTIONS.map((suggestion) => (
                      <Button
                        key={suggestion}
                        variant="outline"
                        size="sm"
                        onClick={() => ask(suggestion)}
                      >
                        {suggestion}
                      </Button>
                    ))}
                  </MessageScrollerItem>
                )}

                {busy && (
                  <MessageScrollerItem>
                    <Marker role="status" className="pl-10">
                      <MarkerContent className="animate-pulse motion-reduce:animate-none">
                        {status}
                      </MarkerContent>
                    </Marker>
                  </MessageScrollerItem>
                )}
              </MessageScrollerContent>
            </MessageScrollerViewport>
            <MessageScrollerButton />
          </MessageScroller>
        </MessageScrollerProvider>
      </main>

      <form
        className="mx-auto w-full max-w-3xl px-4 pt-2 pb-4"
        onSubmit={(event) => {
          event.preventDefault()
          void ask(draft)
        }}
      >
        {/* stay solid while the Send button is disabled */}
        <InputGroup className="bg-white! opacity-100!">
          <InputGroupTextarea
            ref={inputRef}
            autoFocus
            rows={1}
            value={draft}
            aria-label="Your question"
            placeholder="Ask about the animals, photos or the gift shop"
            className="max-h-40 min-h-11"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              // Enter sends, Shift+Enter adds a line
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault()
                void ask(draft)
              }
            }}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              type="submit"
              variant="default"
              size="icon-sm"
              aria-label="Send"
              disabled={busy || !admitted || !draft.trim()}
            >
              <ArrowUpIcon />
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </form>
    </div>
  )
}

export default App
