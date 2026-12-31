import { useState } from "react"
import { TicketIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { showTicket } from "@/lib/chat"

type TicketDialogProps = {
  open: boolean
  notice: string | null // why a new ticket is needed, if there was one before
  onAdmitted: () => void
  onClosed: () => void // once the pop-up has let go of the keyboard
}

/** Asks for an OpenAI API key before the visit starts. It can't be dismissed. */
export function TicketDialog({
  open,
  notice,
  onAdmitted,
  onClosed,
}: TicketDialogProps) {
  const [key, setKey] = useState("")
  const [problem, setProblem] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const message = problem ?? notice

  async function submit() {
    if (!key.trim() || checking) return
    setChecking(true)
    setProblem(null)
    const wrong = await showTicket(key)
    setChecking(false)
    setProblem(wrong)
    if (!wrong) {
      setKey("") // the page doesn't need it any more
      onAdmitted()
    }
  }

  return (
    <Dialog open={open}>
      <DialogContent
        showCloseButton={false}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          onClosed()
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <TicketIcon className="size-5 text-primary" aria-hidden />
            Welcome to Alonzoo!
          </DialogTitle>
          <DialogDescription>
            The ticket price is one OpenAI API key, please.
          </DialogDescription>
        </DialogHeader>

        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <Input
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={key}
            aria-label="OpenAI API key"
            aria-invalid={message !== null}
            aria-describedby="ticket-message"
            placeholder="sk-..."
            onChange={(event) => setKey(event.target.value)}
          />
          <p
            id="ticket-message"
            role="alert"
            className="text-sm text-destructive empty:hidden"
          >
            {message}
          </p>
          <Button type="submit" disabled={checking || !key.trim()}>
            {checking ? "Checking your ticket…" : "Enter Alonzoo"}
          </Button>
        </form>

        <p className="text-xs text-muted-foreground">
          Your key is only used to talk to OpenAI. It isn&apos;t saved, and is
          forgotten when the server stops. Your questions are billed to your
          OpenAI account.{" "}
          <a
            href="https://platform.openai.com/api-keys"
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-4"
          >
            Get a key
          </a>
        </p>
      </DialogContent>
    </Dialog>
  )
}
