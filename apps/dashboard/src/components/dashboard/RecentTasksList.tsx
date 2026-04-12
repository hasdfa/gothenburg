"use client"

import { Flex, Text, Heading } from "@radix-ui/themes"
import type { Task, Project, Milestone } from "@gothenburg/protocol"
import { TaskStatusBadge } from "@/components/tasks/TaskStatusBadge"
import { TaskPriorityBadge } from "@/components/tasks/TaskPriorityBadge"

interface Props {
  tasks: Task[]
  projectMap: Map<string, Project>
  milestoneMap: Map<string, Milestone>
}

export function RecentTasksList({ tasks, projectMap, milestoneMap }: Props) {
  const recentTasks = [...tasks]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 8)

  if (recentTasks.length === 0) return null

  return (
    <Flex direction="column" gap="3">
      <Heading size="3">Recent Tasks</Heading>
      <Flex direction="column">
        {recentTasks.map((task) => {
          const milestone = milestoneMap.get(task.milestoneId)
          const project = milestone ? projectMap.get(milestone.projectId) : undefined
          return (
            <Flex
              key={task.id}
              align="center"
              justify="between"
              py="2"
              px="3"
              className="task-row"
              style={{ cursor: "pointer" }}
            >
              <Flex align="center" gap="3" style={{ flex: 1, minWidth: 0 }}>
                <TaskStatusBadge status={task.status} />
                <Text size="2" weight="medium" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {task.title}
                </Text>
                {project && (
                  <Text size="1" color="gray" style={{ whiteSpace: "nowrap" }}>
                    {project.name}
                  </Text>
                )}
              </Flex>
              <Flex align="center" gap="3">
                <TaskPriorityBadge priority={task.priority} />
              </Flex>
            </Flex>
          )
        })}
      </Flex>
    </Flex>
  )
}
