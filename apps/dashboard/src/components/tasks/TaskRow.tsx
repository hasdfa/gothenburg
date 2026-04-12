"use client"

import { Flex, Text } from "@radix-ui/themes"
import { TaskStatusBadge } from "./TaskStatusBadge"
import { TaskPriorityBadge } from "./TaskPriorityBadge"
import type { Task } from "@gothenburg/protocol"

export function TaskRow({ task, onClick, isSelected }: { task: Task; onClick?: () => void; isSelected?: boolean }) {
  return (
    <Flex
      align="center"
      justify="between"
      py="2"
      px="3"
      className="task-row"
      data-selected={isSelected || undefined}
      aria-selected={isSelected}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          onClick?.()
        }
      }}
      style={{ cursor: "pointer" }}
    >
      <Flex align="center" gap="3" style={{ flex: 1, minWidth: 0 }}>
        <TaskStatusBadge status={task.status} />
        <Text size="2" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {task.title}
        </Text>
      </Flex>
      <Flex align="center" gap="3">
        <TaskPriorityBadge priority={task.priority} />
        <Text size="1" color="gray" style={{ whiteSpace: "nowrap" }}>
          {new Date(task.createdAt as any).toLocaleDateString()}
        </Text>
      </Flex>
    </Flex>
  )
}
