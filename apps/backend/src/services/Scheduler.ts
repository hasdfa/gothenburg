import { BOARD_ASSIGNEE_ID, type Issue, type IssueStatus } from "@gothenburg/protocol"
import type { Repos } from "./Repos.js"

/**
 * Result of attempting to start a worker run for one card. `runId` is returned
 * on success so the caller (and tests) can correlate started work.
 */
export type StartResult = { ok: true; runId: string } | { ok: false; code: string }

/**
 * Injected seam for actually launching a worker. In production this wraps the
 * handler's `tryStartRun(..., { trigger: "auto" })`, which validates the agent,
 * creates a Run, flips the card to `in_progress`, and fires the ACP subprocess.
 * In tests it's a stub, so the scheduler's decision logic can be exercised
 * without spawning real agents.
 */
export type RunStarter = (companyId: string, agentId: string, issueId: string) => StartResult

const STATUS_KEYS: IssueStatus[] = [
  "backlog",
  "todo",
  "in_progress",
  "in_review",
  "done",
  "cancelled",
]

export type OrchestrationStatus = {
  rootId: string
  total: number
  byStatus: Record<IssueStatus, number>
  inFlight: number
  ready: number
  blocked: number
}

/**
 * The board-as-state-machine engine (Milestone 1).
 *
 * An "orchestration" is one root issue whose children form a dependency DAG via
 * `blocks` relations. The scheduler finds children that are ready (`todo` and
 * not blocked), starts a worker per card up to a concurrency cap, and re-ticks
 * whenever a run settles so newly-unblocked cards start automatically.
 *
 * The per-card status transitions (`todo → in_progress → in_review`) already
 * live in `tryStartRun` and `AcpClientPool`; the scheduler only supplies the
 * coordination — *which* card runs *when*.
 */
export class Scheduler {
  private starter: RunStarter | null = null
  /** rootIssueId → companyId for every active orchestration. */
  private active = new Map<string, string>()
  /** Reentrancy guard so a settle-triggered tick can't recurse into itself. */
  private ticking = new Set<string>()
  private maxConcurrency: number
  private autoAdvanceReview: boolean
  private timer: ReturnType<typeof setInterval> | null = null

  constructor(
    private repos: Repos,
    opts: { maxConcurrency?: number; autoAdvanceReview?: boolean } = {}
  ) {
    this.maxConcurrency = Math.max(1, opts.maxConcurrency ?? 4)
    // M1 has no human review/merge gate, so a completed card advances straight
    // to `done` and its dependents unblock. M4 introduces the merge gate and
    // sets this false, parking completed cards at `in_review` for human sign-off.
    this.autoAdvanceReview = opts.autoAdvanceReview ?? true
  }

  /** Wire the production run-starter. Until called, ticks are no-ops. */
  configure(starter: RunStarter): void {
    this.starter = starter
  }

  /** Begin orchestrating a root issue: register it and run an immediate tick. */
  start(companyId: string, rootId: string): OrchestrationStatus {
    this.active.set(rootId, companyId)
    this.tick(rootId)
    return this.status(companyId, rootId)
  }

  /** Stop orchestrating a root (e.g. once it's done). */
  stop(rootId: string): void {
    this.active.delete(rootId)
  }

  isActive(rootId: string): boolean {
    return this.active.has(rootId)
  }

  /** Children that are `todo` and have no unresolved `blocks` predecessor. */
  findReady(companyId: string, rootId: string): Issue[] {
    return this.repos.issues.list(companyId, {
      parentId: rootId,
      status: ["todo"],
      blocked: false,
    })
  }

  /** Number of children currently executing (have a running Run). */
  inFlightCount(companyId: string, rootId: string): number {
    return this.repos.issues.list(companyId, { parentId: rootId, running: true }).length
  }

  /**
   * Evaluate one orchestration and start as many ready cards as the concurrency
   * budget allows. Idempotent: a card the starter accepts immediately leaves the
   * `todo`/ready set (it flips to `in_progress`), so a second tick won't restart
   * it. Returns the run ids started this tick.
   */
  tick(rootId: string): string[] {
    const companyId = this.active.get(rootId)
    if (!companyId || !this.starter) return []
    if (this.ticking.has(rootId)) return []
    this.ticking.add(rootId)
    try {
      const startedRunIds: string[] = []
      let slots = this.maxConcurrency - this.inFlightCount(companyId, rootId)
      if (slots <= 0) return startedRunIds

      for (const card of this.findReady(companyId, rootId)) {
        if (slots <= 0) break
        // One worker per card in M1. Skip cards parked on the human board or
        // with no agent assignee — they can't auto-run.
        const worker = card.assigneeIds.find((id) => id !== BOARD_ASSIGNEE_ID)
        if (!worker) continue
        const result = this.starter(companyId, worker, card.id)
        if (result.ok) {
          startedRunIds.push(result.runId)
          slots--
        }
      }
      return startedRunIds
    } finally {
      this.ticking.delete(rootId)
    }
  }

  /**
   * Pool `onSettled` callback: a run finished, so re-evaluate the orchestration
   * it belonged to. Newly-unblocked downstream cards start on this tick.
   */
  handleSettled(runId: string): void {
    const run = this.repos.runs.get(runId)
    if (!run) return
    const issue = this.repos.issues.get(run.issueId)
    if (!issue?.parentId) return
    if (!this.active.has(issue.parentId)) return
    // The pool already moved a successfully-completed card `in_progress → in_review`.
    // With no review gate (M1), promote it to `done` so dependent cards unblock.
    // Failed/cancelled runs leave the card as-is for the human to inspect.
    if (this.autoAdvanceReview && run.status === "completed" && issue.status === "in_review") {
      this.repos.issues.update(issue.id, { status: "done" })
    }
    this.tick(issue.parentId)
  }

  /** Aggregate counts for an orchestration, for the status endpoint / board. */
  status(companyId: string, rootId: string): OrchestrationStatus {
    const children = this.repos.issues.list(companyId, { parentId: rootId })
    const byStatus = Object.fromEntries(STATUS_KEYS.map((s) => [s, 0])) as Record<
      IssueStatus,
      number
    >
    for (const child of children) byStatus[child.status]++
    return {
      rootId,
      total: children.length,
      byStatus,
      inFlight: this.inFlightCount(companyId, rootId),
      ready: this.findReady(companyId, rootId).length,
      blocked: this.repos.issues.list(companyId, {
        parentId: rootId,
        status: ["todo"],
        blocked: true,
      }).length,
    }
  }

  /**
   * Safety net: periodically re-tick every active orchestration in case a
   * settle event was missed (process restart, dropped callback). The interval
   * is unref'd so it never keeps the process alive on its own.
   */
  startSafetyTimer(intervalMs = 5000): void {
    if (this.timer) return
    this.timer = setInterval(() => {
      for (const rootId of this.active.keys()) this.tick(rootId)
    }, intervalMs)
    this.timer.unref?.()
  }

  stopSafetyTimer(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }
}
