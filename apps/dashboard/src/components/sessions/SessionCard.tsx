"use client"

import { useEffect, useState } from "react"
import { Card, Flex, Text } from "@radix-ui/themes"
import { SessionStatusBadge } from "./SessionStatusBadge"
import type { Session } from "@gothenburg/protocol"

function formatElapsed(ms: number): string {
  const secs = Math.floor(ms / 1000)
  const mins = Math.floor(secs / 60)
  return `${mins}:${String(secs % 60).padStart(2, "0")}`
}

function formatTokens(count: number): string {
  if (count >= 1000) return `${(count / 1000).toFixed(1)}k`
  return String(count)
}

interface SessionCardProps {
  session: Session
  latestEvent?: string
  onClick?: () => void
}

export function SessionCard({ session, latestEvent, onClick }: SessionCardProps) {
  const [elapsed, setElapsed] = useState(session.elapsedMs)

  // Live-update elapsed time every second when running
  useEffect(() => {
    if (session.status !== "running" || !session.startedAt) return
    const startTime = new Date(session.startedAt as any).getTime()

    const update = () => setElapsed(Date.now() - startTime)
    update()
    const interval = setInterval(update, 1000)
    return () => clearInterval(interval)
  }, [session.status, session.startedAt])

  return (
    <Card
      size="1"
      style={{ cursor: onClick ? "pointer" : "default" }}
      onClick={onClick}
    >
      <Flex direction="column" gap="2" p="1">
        <Flex align="center" justify="between">
          <SessionStatusBadge status={session.status} />
          <Text size="1" color="gray">{formatElapsed(elapsed)}</Text>
        </Flex>
        {latestEvent && (
          <Text size="1" color="gray" truncate>{latestEvent}</Text>
        )}
        <Flex align="center" gap="2">
          <Text size="1" color="gray">
            {formatTokens(session.inputTokens)} in / {formatTokens(session.outputTokens)} out
          </Text>
        </Flex>
      </Flex>
    </Card>
  )
}
