import type { DB } from "../db/schema.js"
import { mapRun } from "../db/mappers.js"
import { now, randomId } from "../lib/ids.js"
import type { DailyRunStats, Run, RunEvent, RunStatus, RunStopReason } from "@gothenburg/protocol"

export const runRepo = (db: DB) => ({
  list(filter: { agentId?: string; issueId?: string; companyId?: string } = {}): Run[] {
    const params: any[] = []
    const where: string[] = []
    if (filter.companyId) {
      where.push("i.company_id = ?")
      params.push(filter.companyId)
    }
    if (filter.agentId) {
      where.push("r.agent_id = ?")
      params.push(filter.agentId)
    }
    if (filter.issueId) {
      where.push("r.issue_id = ?")
      params.push(filter.issueId)
    }
    const whereClause = where.length ? " WHERE " + where.join(" AND ") : ""
    const query =
      "SELECT r.* FROM runs r JOIN issues i ON i.id = r.issue_id" +
      whereClause +
      " ORDER BY r.started_at DESC"
    return (db.prepare(query).all(...params) as any[]).map(mapRun)
  },
  get(id: string): Run | null {
    const row = db.prepare("SELECT * FROM runs WHERE id = ?").get(id) as any
    return row ? mapRun(row) : null
  },
  create(input: { agentId: string; issueId: string }): Run {
    const id = randomId("run")
    db.prepare(
      `INSERT INTO runs (id, agent_id, issue_id, status, started_at) VALUES (?, ?, ?, 'running', ?)`
    ).run(id, input.agentId, input.issueId, now())
    return this.get(id)!
  },
  setSession(id: string, acpSessionId: string): void {
    db.prepare("UPDATE runs SET acp_session_id = ? WHERE id = ?").run(acpSessionId, id)
  },
  /**
   * Find the most recent successfully-completed run for this (agent, issue) pair
   * whose ACP session can be resumed.
   *
   * Filtered to status='completed' on purpose: failed/cancelled runs may have left
   * the underlying agent session in an incoherent state — start fresh in those cases.
   */
  findResumableSession(
    agentId: string,
    issueId: string
  ): { sessionId: string; endedAt: string } | null {
    const row = db
      .prepare(
        `SELECT acp_session_id, ended_at
         FROM runs
         WHERE agent_id = ? AND issue_id = ?
           AND status = 'completed'
           AND acp_session_id IS NOT NULL
         ORDER BY ended_at DESC
         LIMIT 1`
      )
      .get(agentId, issueId) as any
    if (!row) return null
    return { sessionId: row.acp_session_id, endedAt: row.ended_at }
  },
  incrementToolCallCount(id: string): void {
    db.prepare("UPDATE runs SET tool_call_count = tool_call_count + 1 WHERE id = ?").run(id)
  },
  finish(id: string, status: RunStatus, stopReason: RunStopReason | null, errorMessage: string | null): Run | null {
    db.prepare(
      `UPDATE runs SET status = ?, stop_reason = ?, error_message = ?, ended_at = ? WHERE id = ?`
    ).run(status, stopReason, errorMessage, now(), id)
    return this.get(id)
  },
  appendEvent(runId: string, event: RunEvent): void {
    db.prepare(
      `INSERT INTO run_events (run_id, payload_json, created_at) VALUES (?, ?, ?)`
    ).run(runId, JSON.stringify(event), now())
  },
  listEvents(runId: string): RunEvent[] {
    return (
      db
        .prepare("SELECT payload_json FROM run_events WHERE run_id = ? ORDER BY id")
        .all(runId) as any[]
    ).map((row) => JSON.parse(row.payload_json) as RunEvent)
  },
  daily(days: number): DailyRunStats[] {
    const rows = db
      .prepare(
        `SELECT substr(started_at, 1, 10) as date,
                COUNT(*) as runs,
                COALESCE(SUM(tool_call_count), 0) as toolCalls
         FROM runs
         WHERE started_at >= date('now', ?)
         GROUP BY substr(started_at, 1, 10)
         ORDER BY date`
      )
      .all(`-${days} days`) as any[]
    const byDate = new Map(rows.map((r) => [r.date, { runs: r.runs, toolCalls: r.toolCalls }]))
    const out: DailyRunStats[] = []
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date()
      d.setUTCDate(d.getUTCDate() - i)
      const date = d.toISOString().slice(0, 10)
      const found = byDate.get(date) ?? { runs: 0, toolCalls: 0 }
      out.push({ date, runs: found.runs, toolCalls: found.toolCalls })
    }
    return out
  },
})
