"use client"

import { useEffect, useRef, useState } from "react"
import { Flex, Text, Box } from "@radix-ui/themes"
import { Wrench, Check, Terminal, AlertTriangle, MessageSquare, RefreshCw, XCircle, Coins } from "lucide-react"
import type { SessionEvent } from "@gothenburg/protocol"

const EVENT_CONFIG: Record<string, { icon: React.ReactNode; label: string; color: string }> = {
  status_change:   { icon: <RefreshCw size={14} />,      label: "Status",    color: "var(--blue-9)" },
  tool_call_start: { icon: <Wrench size={14} />,         label: "Tool",      color: "var(--iris-9)" },
  tool_call_end:   { icon: <Check size={14} />,           label: "Tool Done", color: "var(--green-9)" },
  stdout:          { icon: <Terminal size={14} />,        label: "Output",    color: "var(--gray-11)" },
  stderr:          { icon: <AlertTriangle size={14} />,   label: "Error",     color: "var(--red-9)" },
  agent_message:   { icon: <MessageSquare size={14} />,   label: "Message",   color: "var(--gray-11)" },
  error:           { icon: <XCircle size={14} />,         label: "Error",     color: "var(--red-9)" },
  token_usage:     { icon: <Coins size={14} />,           label: "Tokens",    color: "var(--gray-8)" },
}

function formatElapsed(ms: number): string {
  const secs = Math.floor(ms / 1000)
  const mins = Math.floor(secs / 60)
  return `${mins}:${String(secs % 60).padStart(2, "0")}`
}

function getEventSummary(event: SessionEvent): string {
  const data = event.data as Record<string, unknown>
  switch (event.type) {
    case "status_change":
      return `${data.from ?? "?"} → ${data.to ?? "?"}`
    case "tool_call_start":
      return `${data.tool ?? "unknown"} — ${data.args ?? ""}`
    case "tool_call_end":
      return `${data.tool ?? "unknown"} — ${data.result ?? ""}`
    case "token_usage":
      return `${data.inputTokens ?? 0} in / ${data.outputTokens ?? 0} out`
    case "stdout":
    case "stderr":
      return String(data.output ?? data.message ?? "")
    case "agent_message":
      return String(data.message ?? "")
    case "error":
      return String(data.message ?? data.error ?? "")
    default:
      return event.type
  }
}

interface SessionTimelineProps {
  events: SessionEvent[]
}

export function SessionTimeline({ events }: SessionTimelineProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const isAtBottomRef = useRef(true)

  // Track if user is at the bottom
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const handleScroll = () => {
      isAtBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
    }
    el.addEventListener("scroll", handleScroll)
    return () => el.removeEventListener("scroll", handleScroll)
  }, [])

  // Auto-scroll to bottom when new events arrive (if already at bottom)
  useEffect(() => {
    if (isAtBottomRef.current && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [events.length])

  if (events.length === 0) {
    return (
      <Flex align="center" justify="center" py="6">
        <Text size="2" color="gray">No events yet</Text>
      </Flex>
    )
  }

  return (
    <Box ref={scrollRef} style={{ overflow: "auto", flex: 1 }}>
      <Flex direction="column">
        {events.map((event) => {
          const config = EVENT_CONFIG[event.type] ?? { icon: null, label: event.type, color: "var(--gray-8)" }
          const isExpanded = expandedId === event.id
          const isRunningTool = event.type === "tool_call_start"

          return (
            <Box
              key={event.id}
              className={`session-timeline-row${isRunningTool ? " session-running-indicator" : ""}`}
              style={{ cursor: "pointer" }}
              onClick={() => setExpandedId(isExpanded ? null : event.id)}
            >
              <Flex align="center" gap="3" px="3" py="2">
                <Flex align="center" gap="1" style={{ width: 90, flexShrink: 0 }}>
                  <Box style={{ color: config.color }}>{config.icon}</Box>
                  <Text size="1" color="gray">{config.label}</Text>
                </Flex>
                <Text size="2" style={{ flex: 1 }} truncate>
                  {getEventSummary(event)}
                </Text>
                <Text size="1" color="gray" style={{ flexShrink: 0 }}>
                  {formatElapsed(event.elapsedMs)}
                </Text>
              </Flex>
              {isExpanded && (
                <Box px="3" pb="2">
                  <pre style={{
                    fontSize: 11,
                    color: "var(--gray-11)",
                    background: "var(--gray-a2)",
                    borderRadius: 4,
                    padding: 8,
                    overflow: "auto",
                    maxHeight: 200,
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-all",
                  }}>
                    {JSON.stringify(event.data, null, 2)}
                  </pre>
                </Box>
              )}
            </Box>
          )
        })}
      </Flex>
    </Box>
  )
}
