"use client"

import { Flex, Text } from "@radix-ui/themes"
import { TaskRow } from "./TaskRow"
import type { Task } from "@gothenburg/protocol"

export function TaskListView({ tasks, onTaskClick, selectedTaskId }: { tasks: Task[]; onTaskClick?: (task: Task) => void; selectedTaskId?: string | null }) {
  if (tasks.length === 0) {
    return (
      <Flex align="center" justify="center" py="9">
        <Text color="gray" size="2">No tasks yet. Create one to get started.</Text>
      </Flex>
    )
  }

  return (
    <Flex direction="column" style={{ width: "100%" }}>
      {tasks.map((task) => (
        <TaskRow key={task.id} task={task} onClick={() => onTaskClick?.(task)} isSelected={task.id === selectedTaskId} />
      ))}
    </Flex>
  )
}
