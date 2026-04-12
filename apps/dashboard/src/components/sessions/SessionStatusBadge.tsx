"use client"

import { Flex, Text } from "@radix-ui/themes"
import { SESSION_STATUSES } from "@/lib/constants"

export function SessionStatusBadge({ status }: { status: string }) {
  const s = SESSION_STATUSES.find((s) => s.value === status)
  return (
    <Flex align="center" gap="1">
      <div style={{
        width: 6,
        height: 6,
        borderRadius: "50%",
        background: s?.color ?? "var(--gray-8)",
      }} />
      <Text size="1" color="gray">{s?.label ?? status}</Text>
    </Flex>
  )
}
