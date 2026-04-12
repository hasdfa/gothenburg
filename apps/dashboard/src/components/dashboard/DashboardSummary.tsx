"use client"

import { Card, Flex, Text, Heading } from "@radix-ui/themes"
import type { Task } from "@gothenburg/protocol"

interface Props {
  tasks: Task[]
}

export function DashboardSummary({ tasks }: Props) {
  const total = tasks.length
  const inProgress = tasks.filter(t => t.status === "in_progress").length
  const todo = tasks.filter(t => t.status === "todo").length
  const done = tasks.filter(t => t.status === "done").length
  const urgent = tasks.filter(t => t.priority === "urgent" && t.status !== "done" && t.status !== "cancelled").length

  const stats = [
    { label: "Total Tasks", value: total, dotColor: "var(--gray-9)" },
    { label: "Todo", value: todo, dotColor: "var(--gray-9)" },
    { label: "In Progress", value: inProgress, dotColor: "var(--yellow-9)" },
    { label: "Done", value: done, dotColor: "var(--green-9)" },
    { label: "Urgent", value: urgent, dotColor: "var(--red-9)" },
  ]

  return (
    <Flex gap="3" wrap="wrap">
      {stats.map((s) => (
        <Card key={s.label} style={{ flex: "1 1 140px", minWidth: 140 }}>
          <Flex direction="column" gap="1" p="1">
            <Flex align="center" gap="2">
              <div style={{ width: 8, height: 8, borderRadius: "50%", background: s.dotColor, flexShrink: 0 }} />
              <Text size="1" color="gray">{s.label}</Text>
            </Flex>
            <Heading size="5" ml="4">{s.value}</Heading>
          </Flex>
        </Card>
      ))}
    </Flex>
  )
}
