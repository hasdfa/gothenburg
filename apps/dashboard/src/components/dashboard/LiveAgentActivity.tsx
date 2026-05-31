"use client"

import { useState } from "react"
import Link from "next/link"
import { Card, Flex, Text } from "@radix-ui/themes"
import { AgentAvatar } from "../common/AgentAvatar"
import { StatusBadge } from "../common/StatusBadge"
import { useMessages } from "../../lib/hooks"
import type { Agent, Issue, Message, ToolCall } from "@gothenburg/protocol"
import styles from "./LiveAgentActivity.module.css"

type ToolCallTraceProps = {
  toolCalls: readonly ToolCall[]
  duration: number
}

function ToolCallTrace({ toolCalls, duration }: ToolCallTraceProps) {
  const [expanded, setExpanded] = useState(false)

  if (toolCalls.length === 0) return null

  return (
    <div className={styles.toolCallTrace}>
      <button className={styles.toolCallHeader} onClick={() => setExpanded(!expanded)}>
        <span className={styles.workingIcon}>⚡</span>
        <Text size="1" color="gray">
          Working for {Math.round(duration / 1000)}s
        </Text>
        <Text size="1" color="gray">
          · called {toolCalls.length} tool{toolCalls.length !== 1 ? "s" : ""}
        </Text>
        <span className={styles.chevron}>{expanded ? "▾" : "▸"}</span>
      </button>
      {expanded && (
        <div className={styles.toolCallList}>
          {toolCalls.map((tc) => (
            <div key={tc.id} className={styles.toolCallItem}>
              <Flex gap="2" align="center">
                <span className={styles.toolIcon}>{tc.success ? "✓" : "✗"}</span>
                <Text size="1" weight="medium">
                  {tc.name}
                </Text>
                <Text size="1" color="gray">
                  {tc.durationMs}ms
                </Text>
              </Flex>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

type MessageBubbleProps = {
  message: Message
  agentName: string
}

function MessageBubble({ message, agentName }: MessageBubbleProps) {
  const duration = message.toolCalls.reduce((sum, tc) => sum + tc.durationMs, 0)

  return (
    <div className={styles.messageBubble}>
      <Text size="2" className={styles.messageContent}>
        {message.content}
      </Text>
      <ToolCallTrace toolCalls={message.toolCalls} duration={duration} />
    </div>
  )
}

type AgentActivityCardProps = {
  agent: Agent
  issue: Issue
}

function AgentActivityCard({ agent, issue }: AgentActivityCardProps) {
  const { data: messages } = useMessages(issue.id)
  const items: Message[] = (messages ?? []).slice(-3)
  return (
    <Card className={styles.activityCard}>
      <Flex direction="column" gap="3">
        <Flex justify="between" align="start">
          <Flex gap="2" align="center">
            <AgentAvatar
              letter={agent.avatarLetter}
              name={agent.name}
              status={agent.status}
              size="md"
            />
            <Flex direction="column" gap="0">
              <Flex gap="2" align="center">
                <Text size="2" weight="medium">
                  {agent.name}
                </Text>
                <StatusBadge status={agent.status} type="agent" size="1" />
              </Flex>
              <Text size="1" color="gray">
                Live now
              </Text>
            </Flex>
          </Flex>
          <Link href={`/issues/${issue.identifier}`} className={styles.issueLink}>
            <Text size="1" color="blue">
              →
            </Text>
          </Link>
        </Flex>

        <Link href={`/issues/${issue.identifier}`} className={styles.issueLink}>
          <Text size="1" color="gray">
            {issue.identifier}
          </Text>
          <Text size="2">
            {issue.title}
          </Text>
        </Link>

        <div className={styles.messageList}>
          {items.map((msg) => (
            <MessageBubble key={msg.id} message={msg} agentName={agent.name} />
          ))}
        </div>
      </Flex>
    </Card>
  )
}

type LiveAgentActivityProps = {
  agents: Agent[]
  issues: Issue[]
}

export function LiveAgentActivity({ agents, issues }: LiveAgentActivityProps) {
  const liveAgents = agents.filter((a) => a.status === "running")

  if (liveAgents.length === 0) {
    return (
      <Card className={styles.emptyCard}>
        <Flex direction="column" align="center" gap="2" py="4">
          <Text size="2" color="gray">
            No agents currently running
          </Text>
          <Text size="1" color="gray">
            Agents will appear here when they start working on issues
          </Text>
        </Flex>
      </Card>
    )
  }

  return (
    <Flex direction="column" gap="3">
      <Text size="3" weight="medium">
        Agents
      </Text>
      {liveAgents.map((agent) => {
        // Pick the most recent assigned issue (running runs may not have flipped issue.status yet)
        const agentIssue =
          issues.find(
            (i) => i.assigneeIds.includes(agent.id) && i.status === "in_progress"
          ) ?? issues.filter((i) => i.assigneeIds.includes(agent.id)).slice(-1)[0]
        if (!agentIssue) return null

        return <AgentActivityCard key={agent.id} agent={agent} issue={agentIssue} />
      })}
    </Flex>
  )
}
