"use client"

import Link from "next/link"
import { Card, Flex, Text } from "@radix-ui/themes"
import { StatusBadge } from "../common/StatusBadge"
import { AgentAvatar } from "../common/AgentAvatar"
import { formatRelative } from "../../lib/formatRelative"
import type { Issue, Agent } from "@gothenburg/protocol"
import styles from "./RecentTasks.module.css"

type TaskItemProps = {
  issue: Issue
  agent?: Agent
}

function TaskItem({ issue, agent }: TaskItemProps) {
  return (
    <Link href={`/issues/${issue.identifier}`} className={styles.taskLink}>
      <Flex direction="column" gap="2" className={styles.taskItem}>
        <Text size="2" className={styles.taskTitle}>
          {issue.title}
        </Text>
        <Flex gap="2" align="center" wrap="wrap">
          <StatusBadge status={issue.status} type="issue" size="1" />
          <Text size="1" color="gray">
            {issue.identifier}
          </Text>
          {agent && (
            <Flex gap="1" align="center">
              <AgentAvatar
                letter={agent.avatarLetter}
                name={agent.name}
                status={agent.status}
                size="sm"
                showStatus={false}
              />
              <Text size="1" color="gray">
                {agent.name}
              </Text>
            </Flex>
          )}
          <Text size="1" color="gray">
            {formatRelative(issue.updatedAt)}
          </Text>
        </Flex>
      </Flex>
    </Link>
  )
}

type RecentTasksProps = {
  issues: Issue[]
  agents: Agent[]
}

export function RecentTasks({ issues, agents }: RecentTasksProps) {
  const agentMap = new Map(agents.map((a) => [a.id, a]))

  const sortedIssues = [...issues]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 5)

  return (
    <Card className={styles.card}>
      <Flex direction="column" gap="3">
        <Text size="3" weight="medium">
          Recent Tasks
        </Text>
        <div className={styles.taskList}>
          {sortedIssues.map((issue) => (
            <TaskItem
              key={issue.id}
              issue={issue}
              agent={issue.assigneeIds.map((id) => agentMap.get(id)).find(Boolean)}
            />
          ))}
        </div>
      </Flex>
    </Card>
  )
}
