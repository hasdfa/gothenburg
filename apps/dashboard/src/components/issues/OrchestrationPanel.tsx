"use client"

import { useState } from "react"
import { Badge, Button, Card, Flex, Text } from "@radix-ui/themes"
import { GitBranch, Loader2 } from "lucide-react"
import type { Issue } from "@gothenburg/protocol"
import { BOARD_ASSIGNEE_ID } from "@gothenburg/protocol"
import { useOrchestration } from "../../lib/hooks"
import { api } from "../../lib/api"
import styles from "./OrchestrationPanel.module.css"

const fmtDuration = (ms: number): string => {
  if (!ms) return "—"
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s}s`
  return `${Math.floor(s / 60)}m ${s % 60}s`
}

/**
 * Mission-control card for an orchestration root: progress across its sub-tasks,
 * an effort roll-up (runs / tool calls / time), and a Plan/Replan action.
 * Renders only for issues that are (or can become) orchestrations.
 */
export function OrchestrationPanel({ issue }: { issue: Issue }) {
  const { data: status, loading, refresh } = useOrchestration(issue.id)
  const [acting, setActing] = useState<string | null>(null)

  const hasChildren = (status?.total ?? 0) > 0
  const hasOrchestrator = issue.assigneeIds.some((id) => id !== BOARD_ASSIGNEE_ID)
  // Hide entirely for ordinary leaf issues with no orchestration potential.
  if (!hasChildren && !hasOrchestrator) return null

  const run = async (fn: () => Promise<unknown>, key: string) => {
    setActing(key)
    try {
      await fn()
      refresh()
    } finally {
      setActing(null)
    }
  }

  const e = status?.effort
  const done = status?.byStatus.done ?? 0

  return (
    <Card className={styles.panel}>
      <Flex justify="between" align="center" mb="2">
        <Flex gap="2" align="center">
          <GitBranch size={14} />
          <Text size="2" weight="medium">Orchestration</Text>
        </Flex>
        <Flex gap="2">
          <Button
            size="1"
            variant="soft"
            disabled={acting !== null}
            onClick={() => run(() => api.orchestrations.plan(issue.id), "plan")}
            title="Have the orchestrator (re)decompose this issue into a plan for your approval"
          >
            {acting === "plan" ? <Loader2 size={12} className={styles.spin} /> : <GitBranch size={12} />}
            {hasChildren ? "Replan" : "Generate plan"}
          </Button>
          {hasChildren && (
            <Button
              size="1"
              disabled={acting !== null}
              onClick={() => run(() => api.orchestrations.start(issue.id), "run")}
              title="Re-evaluate the board and start any ready sub-tasks"
            >
              {acting === "run" ? <Loader2 size={12} className={styles.spin} /> : null}
              Run ready
            </Button>
          )}
        </Flex>
      </Flex>

      {loading && !status && <Text size="1" color="gray">Loading…</Text>}

      {hasChildren && status && (
        <>
          <Flex gap="2" align="center" wrap="wrap" mb="2">
            <Text size="1" color="gray">{done}/{status.total} done</Text>
            {status.inFlight > 0 && <Badge size="1" color="blue">{status.inFlight} running</Badge>}
            {status.ready > 0 && <Badge size="1" color="green">{status.ready} ready</Badge>}
            {status.blocked > 0 && <Badge size="1" color="orange">{status.blocked} blocked</Badge>}
          </Flex>
          <div className={styles.progress}>
            <div
              className={styles.progressFill}
              style={{ width: `${status.total ? (done / status.total) * 100 : 0}%` }}
            />
          </div>
          {e && (
            <Flex gap="4" mt="2" wrap="wrap">
              <Stat label="Runs" value={String(e.runs)} />
              <Stat label="Tool calls" value={String(e.toolCalls)} />
              <Stat label="Agent time" value={fmtDuration(e.durationMs)} />
              <Stat label="Cost" value={e.cost > 0 ? `$${e.cost.toFixed(2)}` : "n/a"} />
            </Flex>
          )}
        </>
      )}
    </Card>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Flex direction="column">
      <Text size="3" weight="medium">{value}</Text>
      <Text size="1" color="gray">{label}</Text>
    </Flex>
  )
}
