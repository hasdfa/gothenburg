"use client"

import { Flex, Text } from "@radix-ui/themes"
import { TASK_STATUSES } from "@/lib/constants"

const statusBgMap: Record<string, string> = {
  backlog: "var(--gray-a3)",
  todo: "var(--gray-a3)",
  in_progress: "var(--yellow-a3)",
  in_review: "var(--blue-a3)",
  done: "var(--green-a3)",
  cancelled: "var(--red-a3)",
}

export function TaskStatusBadge({ status }: { status: string }) {
  const config = TASK_STATUSES.find((s) => s.value === status)
  if (!config) return null

  return (
    <Flex
      align="center"
      gap="1"
      style={{
        padding: "1px 6px",
        borderRadius: 4,
        background: statusBgMap[status] || "var(--gray-a3)",
      }}
    >
      <div
        style={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          background: config.color,
          flexShrink: 0,
        }}
      />
      <Text size="1" weight="medium" style={{ whiteSpace: "nowrap" }}>
        {config.label}
      </Text>
    </Flex>
  )
}
