"use client"

import { useState, useEffect } from "react"
import { Box, Flex, Text, IconButton, Tabs } from "@radix-ui/themes"
import { X } from "lucide-react"
import { SessionStatusBadge } from "./SessionStatusBadge"
import { SessionTimeline } from "./SessionTimeline"
import { useSessionEventStream } from "@/hooks/use-session-events"
import type { Session, SessionEvent } from "@gothenburg/protocol"

function formatElapsed(ms: number): string {
  const secs = Math.floor(ms / 1000)
  const mins = Math.floor(secs / 60)
  return `${mins}:${String(secs % 60).padStart(2, "0")}`
}

function formatTokens(count: number): string {
  if (count >= 1000) return `${(count / 1000).toFixed(1)}k`
  return String(count)
}

interface SessionDetailPanelProps {
  session: Session
  onClose: () => void
}

export function SessionDetailPanel({ session, onClose }: SessionDetailPanelProps) {
  // Connect SSE for any non-terminal session state
  const isActive = !["completed", "failed", "cancelled", "pending"].includes(session.status)
  const { events } = useSessionEventStream(
    isActive ? session.id : undefined
  )

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    document.addEventListener("keydown", handleKeyDown)
    return () => document.removeEventListener("keydown", handleKeyDown)
  }, [onClose])

  // Live elapsed time
  const [elapsed, setElapsed] = useState(session.elapsedMs)
  useEffect(() => {
    if (!isActive || !session.startedAt) return
    const startTime = new Date(session.startedAt as any).getTime()
    const update = () => setElapsed(Date.now() - startTime)
    update()
    const interval = setInterval(update, 1000)
    return () => clearInterval(interval)
  }, [session.status, session.startedAt])

  return (
    <Box className="session-detail-panel" role="complementary">
      {/* Header */}
      <Flex align="center" justify="between" px="4" py="3"
        style={{ borderBottom: "1px solid var(--gray-a3)" }}>
        <Flex align="center" gap="3">
          <Flex direction="column" gap="1">
            <Flex align="center" gap="2">
              <Text size="2" weight="medium" style={{ fontFamily: "monospace" }}>
                {session.id.slice(0, 12)}…
              </Text>
              <SessionStatusBadge status={session.status} />
            </Flex>
            <Flex align="center" gap="3">
              <Text size="1" color="gray">{formatElapsed(elapsed)}</Text>
              <Text size="1" color="gray">
                {formatTokens(session.inputTokens)} in / {formatTokens(session.outputTokens)} out
              </Text>
            </Flex>
          </Flex>
        </Flex>
        <IconButton variant="ghost" size="1" onClick={onClose} aria-label="Close panel">
          <X size={16} />
        </IconButton>
      </Flex>

      {/* Progress bar */}
      {events.length > 0 && (
        <Box className="session-progress-bar" mx="4" mt="3">
          {events.map((event) => {
            const colorMap: Record<string, string> = {
              status_change: "var(--blue-9)",
              tool_call_start: "var(--iris-9)",
              tool_call_end: "var(--green-9)",
              stdout: "var(--gray-8)",
              stderr: "var(--red-9)",
              agent_message: "var(--gray-11)",
              error: "var(--red-9)",
              token_usage: "var(--gray-6)",
            }
            return (
              <div
                key={event.id}
                className="session-progress-segment"
                style={{
                  flex: 1,
                  background: colorMap[event.type] ?? "var(--gray-6)",
                }}
              />
            )
          })}
        </Box>
      )}

      {/* Tabs: Transcript | Debug */}
      <Tabs.Root defaultValue="transcript" style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <Tabs.List mx="4" mt="3">
          <Tabs.Trigger value="transcript">Transcript</Tabs.Trigger>
          <Tabs.Trigger value="debug">Debug</Tabs.Trigger>
        </Tabs.List>

        <Tabs.Content value="transcript" style={{ flex: 1, overflow: "auto", display: "flex", flexDirection: "column" }}>
          <Box p="2" style={{ flex: 1, display: "flex", flexDirection: "column" }}>
            <SessionTimeline events={events} />
          </Box>
        </Tabs.Content>

        <Tabs.Content value="debug" style={{ flex: 1, overflow: "auto" }}>
          <Box p="4">
            <pre style={{
              fontSize: 11,
              color: "var(--gray-11)",
              whiteSpace: "pre-wrap",
              wordBreak: "break-all",
            }}>
              {JSON.stringify(events, null, 2)}
            </pre>
          </Box>
        </Tabs.Content>
      </Tabs.Root>
    </Box>
  )
}
