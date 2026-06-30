"use client"

import { useState } from "react"
import { Badge, Button, Callout, Card, Flex, Heading, Text, TextField } from "@radix-ui/themes"
import { KeyRound, Lock, CreditCard, ShieldCheck } from "lucide-react"
import type { Issue } from "@gothenburg/protocol"
import { BOARD_ASSIGNEE_ID } from "@gothenburg/protocol"
import { api } from "../../lib/api"

/**
 * Detect what (if anything) this human task is requesting from the operator.
 * `secret:<key>` → an encrypted credential; `spend` → a real-money authorization.
 */
function detectRequest(issue: Issue): { kind: "secret"; key: string } | { kind: "spend" } | null {
  if (!issue.assigneeIds.includes(BOARD_ASSIGNEE_ID)) return null
  const secretLabel = issue.labels.find((l) => l.startsWith("secret:"))
  if (secretLabel) {
    const key = secretLabel.slice("secret:".length).trim()
    if (key) return { kind: "secret", key }
  }
  if (issue.labels.includes("spend")) return { kind: "spend" }
  return null
}

/**
 * Secure credential card shown on a human task that requests a credential or
 * spend authorization. The value is submitted once over TLS straight to the
 * encrypted secrets store — it is never placed in the task chat or logged.
 * Submitting auto-completes the task so blocked agents resume.
 */
export function CredentialCard({ issue, onSubmitted }: { issue: Issue; onSubmitted?: () => void }) {
  const request = detectRequest(issue)
  const [value, setValue] = useState("")
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!request) return null

  const isDone = done || issue.status === "done"

  const submit = async (key: string, kind: string) => {
    if (!value.trim()) return
    setBusy(true)
    setError(null)
    try {
      await api.secrets.set({ key, value, kind, note: note || undefined, issueId: issue.id })
      setValue("") // clear from memory immediately
      setDone(true)
      onSubmitted?.()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to store credential")
    } finally {
      setBusy(false)
    }
  }

  if (isDone) {
    return (
      <Card>
        <Flex align="center" gap="2">
          <ShieldCheck size={16} color="var(--green-9)" />
          <Text size="2" weight="medium">
            {request.kind === "secret"
              ? `Credential “${request.key}” stored securely`
              : "Spending authorization recorded"}
          </Text>
        </Flex>
      </Card>
    )
  }

  if (request.kind === "spend") {
    const cardKey = `payment_card`
    return (
      <Card>
        <Flex direction="column" gap="3">
          <Flex align="center" gap="2">
            <CreditCard size={16} />
            <Heading size="3">Spending authorization needed</Heading>
            <Badge color="amber">money</Badge>
          </Flex>
          <Text size="2" color="gray">{issue.title}</Text>
          <Callout.Root color="amber" size="1">
            <Callout.Icon><Lock size={14} /></Callout.Icon>
            <Callout.Text>
              For real-money spend, set up a payment card with a limit scoped only to this company,
              then enter its details below. They’re encrypted at rest and never shown to the agents
              or written to the task log. Prefer a virtual/disposable card with a hard cap.
            </Callout.Text>
          </Callout.Root>
          <TextField.Root
            placeholder="Card details / payment reference"
            type="password"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <TextField.Root
            placeholder="Note (e.g. limit $200/mo, expires…) — optional, stored too"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          {error && <Text size="1" color="red">{error}</Text>}
          <Flex gap="2">
            <Button onClick={() => void submit(cardKey, "spend")} disabled={busy || !value.trim()}>
              <Lock size={14} /> {busy ? "Storing…" : "Store securely & unblock"}
            </Button>
          </Flex>
        </Flex>
      </Card>
    )
  }

  return (
    <Card>
      <Flex direction="column" gap="3">
        <Flex align="center" gap="2">
          <KeyRound size={16} />
          <Heading size="3">Credential requested</Heading>
          <Badge color="iris">secret:{request.key}</Badge>
        </Flex>
        <Text size="2" color="gray">{issue.title}</Text>
        <Callout.Root color="iris" size="1">
          <Callout.Icon><Lock size={14} /></Callout.Icon>
          <Callout.Text>
            Paste the value below. It’s encrypted at rest, referenced by its key, and never exposed
            to the agents or written into the task chat.
          </Callout.Text>
        </Callout.Root>
        <TextField.Root
          placeholder={`Value for ${request.key}`}
          type="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoComplete="off"
        />
        {error && <Text size="1" color="red">{error}</Text>}
        <Flex gap="2">
          <Button onClick={() => void submit(request.key, "secret")} disabled={busy || !value.trim()}>
            <Lock size={14} /> {busy ? "Storing…" : "Store securely & unblock"}
          </Button>
        </Flex>
      </Flex>
    </Card>
  )
}
