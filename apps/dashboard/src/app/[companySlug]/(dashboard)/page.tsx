"use client"

import { Flex, Heading, Grid } from "@radix-ui/themes"
import { StatsCard } from "../../../components/common/StatsCard"
import { LiveAgentActivity } from "../../../components/dashboard/LiveAgentActivity"
import { RecentActivity } from "../../../components/dashboard/RecentActivity"
import { RecentTasks } from "../../../components/dashboard/RecentTasks"
import { ActivityChart } from "../../../components/dashboard/ActivityChart"
import { useAgents, useDailyRunStats, useIssues, useActivity } from "../../../lib/hooks"
import { useCompanyHref } from "../../../lib/activeCompany"
import styles from "./page.module.css"

export default function DashboardPage() {
  const href = useCompanyHref()
  const { data: agents } = useAgents()
  const { data: issues } = useIssues()
  const { data: activity } = useActivity()
  const { data: daily } = useDailyRunStats(14)

  const agentList = agents ?? []
  const issueList = issues ?? []
  const activityList = activity ?? []

  const running = agentList.filter((a) => a.status === "running").length
  const paused = agentList.filter((a) => a.status === "paused").length
  const errors = agentList.filter((a) => a.status === "error").length
  const inProgress = issueList.filter((i) => i.status === "in_progress").length
  const open = issueList.filter((i) => i.status !== "done" && i.status !== "cancelled").length

  return (
    <div className={styles.page}>
      <Heading size="6" mb="4">Dashboard</Heading>

      <Grid columns="3" gap="4" className={styles.mainGrid}>
        <div className={styles.leftColumn}>
          <LiveAgentActivity agents={agentList} issues={issueList} />
        </div>

        <div className={styles.centerColumn}>
          <Flex direction="column" gap="4">
            <Grid columns="2" gap="3">
              <StatsCard
                value={agentList.length}
                label="Agents Enabled"
                description={`${running} running, ${paused} paused, ${errors} errors`}
                href={href("/agents")}
              />
              <StatsCard
                value={inProgress}
                label="Tasks In Progress"
                description={`${open} open`}
                href={href("/issues")}
              />
              <StatsCard
                value="—"
                label="Month Spend"
                description="ACP does not expose tokens"
                href={href("/costs")}
              />
              <StatsCard
                value="0"
                label="Pending Approvals"
                description="Awaiting board review"
                href={href("/approvals")}
              />
            </Grid>

            <Grid columns="2" gap="3">
              <ActivityChart
                title="Run Activity"
                subtitle="Last 14 days"
                data={(daily ?? []).map((d) => ({ date: d.date, runs: d.runs }))}
              />
              <ActivityChart
                title="Tool Calls"
                subtitle="Last 14 days"
                data={(daily ?? []).map((d) => ({ date: d.date, runs: d.toolCalls }))}
              />
            </Grid>
          </Flex>
        </div>

        <div className={styles.rightColumn}>
          <Flex direction="column" gap="4">
            <RecentActivity entries={activityList} />
            <RecentTasks issues={issueList} agents={agentList} />
          </Flex>
        </div>
      </Grid>
    </div>
  )
}
