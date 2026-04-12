"use client"

import { Flex, Text } from "@radix-ui/themes"
import { TASK_PRIORITIES } from "@/lib/constants"

const priorityBgMap: Record<string, string> = {
  urgent: "var(--red-a3)",
  high: "var(--orange-a3)",
  medium: "var(--yellow-a3)",
  low: "var(--blue-a3)",
  none: "var(--gray-a3)",
}

export function TaskPriorityBadge({ priority }: { priority: string }) {
  const config = TASK_PRIORITIES.find((p) => p.value === priority)
  if (!config) return null

  return (
    <Flex
      align="center"
      gap="1"
      style={{
        padding: "1px 6px",
        borderRadius: 4,
        background: priorityBgMap[priority] || "var(--gray-a3)",
      }}
    >
      <Text size="1" weight="medium" style={{ color: config.color, whiteSpace: "nowrap" }}>
        {config.label}
      </Text>
    </Flex>
  )
}
