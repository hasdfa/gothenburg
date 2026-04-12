"use client"

import { Flex, Heading, Text, Spinner } from "@radix-ui/themes"
import { useSessions } from "@/hooks/use-sessions"
import { SessionStatusBadge } from "@/components/sessions/SessionStatusBadge"

function formatTokens(count: number): string {
  if (count >= 1000) return `${(count / 1000).toFixed(1)}k`
  return String(count)
}

export default function SessionsPage() {
  const { sessions, isLoading } = useSessions()

  return (
    <Flex direction="column" style={{ height: "100%" }}>
      <Flex align="center" justify="between" px="5" py="3"
        style={{ borderBottom: "1px solid var(--gray-a3)" }}>
        <Heading size="5">Sessions</Heading>
        <Text size="2" color="gray">{sessions.length} total</Text>
      </Flex>
      {isLoading ? (
        <Flex align="center" justify="center" style={{ flex: 1 }}>
          <Spinner size="3" />
        </Flex>
      ) : sessions.length === 0 ? (
        <Flex direction="column" align="center" justify="center" gap="2" style={{ flex: 1 }}>
          <Text size="2" color="gray">No sessions yet</Text>
          <Text size="1" color="gray">Sessions are created when agents start working on tasks.</Text>
        </Flex>
      ) : (
        <Flex direction="column" px="5" py="3">
          {/* Header row */}
          <Flex align="center" gap="3" py="2"
            style={{ borderBottom: "1px solid var(--gray-a3)" }}>
            <Text size="1" weight="medium" color="gray" style={{ width: 160 }}>ID</Text>
            <Text size="1" weight="medium" color="gray" style={{ width: 100 }}>Status</Text>
            <Text size="1" weight="medium" color="gray" style={{ width: 120 }}>Tokens</Text>
            <Text size="1" weight="medium" color="gray" style={{ flex: 1 }}>Created</Text>
          </Flex>
          {sessions.map((s) => (
            <Flex key={s.id} align="center" gap="3" py="2"
              className="session-timeline-row">
              <Text size="2" style={{ fontFamily: "monospace", width: 160 }}>
                {s.id.slice(0, 16)}
              </Text>
              <Flex style={{ width: 100 }}>
                <SessionStatusBadge status={s.status} />
              </Flex>
              <Text size="1" color="gray" style={{ width: 120 }}>
                {formatTokens(s.inputTokens)} in / {formatTokens(s.outputTokens)} out
              </Text>
              <Text size="1" color="gray" style={{ flex: 1 }}>
                {new Date(s.createdAt as any).toLocaleString()}
              </Text>
            </Flex>
          ))}
        </Flex>
      )}
    </Flex>
  )
}
