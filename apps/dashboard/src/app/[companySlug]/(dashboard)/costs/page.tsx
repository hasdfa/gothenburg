"use client"

import { Flex, Heading, Card, Text, Tabs, Grid, Callout } from "@radix-ui/themes"
import { StatsCard } from "../../../../components/common/StatsCard"
import { AgentAvatar } from "../../../../components/common/AgentAvatar"
import { useAgents, useRuns } from "../../../../lib/hooks"
import styles from "./page.module.css"

export default function CostsPage() {
  const { data: agents } = useAgents()
  const { data: runs } = useRuns()

  const totalRuns = runs?.length ?? 0
  const totalToolCalls = (runs ?? []).reduce((s, r) => s + r.toolCallCount, 0)

  const agentStats = (agents ?? []).map((agent) => {
    const agentRuns = (runs ?? []).filter((r) => r.agentId === agent.id)
    return {
      agent,
      runCount: agentRuns.length,
      toolCalls: agentRuns.reduce((s, r) => s + r.toolCallCount, 0),
    }
  })

  return (
    <div className={styles.page}>
      <Heading size="6" mb="1">Costs</Heading>
      <Text size="2" color="gray" mb="4" as="p">
        ACP-driven runs do not surface token counts or per-call costs from the protocol itself.
        Stats below count runs and tool calls; dollar amounts will appear once a billing wrapper
        is added.
      </Text>

      <Callout.Root color="amber" mb="4">
        <Callout.Text>
          Cost tracking is unavailable while running on stock ACP. Tokens and cost per call are
          not exposed by the Agent Client Protocol; they will be wired in when an instrumented
          adapter ships.
        </Callout.Text>
      </Callout.Root>

      <Grid columns="4" gap="4" mb="6">
        <StatsCard value="—" label="Inference spend" description="Not tracked (ACP)" />
        <StatsCard value={String(totalRuns)} label="Total runs" description="across all agents" />
        <StatsCard value={String(totalToolCalls)} label="Tool calls" description="across all runs" />
        <StatsCard value="Open" label="Budget" description="No cap configured" />
      </Grid>

      <Tabs.Root defaultValue="overview">
        <Tabs.List>
          <Tabs.Trigger value="overview">Overview</Tabs.Trigger>
          <Tabs.Trigger value="budgets">Budgets</Tabs.Trigger>
        </Tabs.List>

        <Tabs.Content value="overview" className={styles.tabContent}>
          <Card className={styles.sectionCard} mt="4">
            <Text size="2" weight="medium" mb="1">By agent</Text>
            <Text size="1" color="gray" mb="3" as="p">
              Run and tool-call counts per employee.
            </Text>

            <div className={styles.agentList}>
              {agentStats.map(({ agent, runCount, toolCalls }) => (
                <Flex
                  key={agent.id}
                  justify="between"
                  align="center"
                  className={styles.agentRow}
                >
                  <Flex gap="2" align="center">
                    <AgentAvatar
                      letter={agent.avatarLetter}
                      name={agent.name}
                      status={agent.status}
                      size="sm"
                    />
                    <Text size="2">{agent.name}</Text>
                  </Flex>
                  <Flex gap="4" align="center">
                    <Text size="1" color="gray">{runCount} runs</Text>
                    <Text size="2" weight="medium">{toolCalls} tool calls</Text>
                  </Flex>
                </Flex>
              ))}
              {agentStats.length === 0 && (
                <Text size="2" color="gray">No employees yet</Text>
              )}
            </div>
          </Card>
        </Tabs.Content>

        <Tabs.Content value="budgets" className={styles.tabContent}>
          <Text color="gray">Budget configuration coming soon...</Text>
        </Tabs.Content>
      </Tabs.Root>
    </div>
  )
}
