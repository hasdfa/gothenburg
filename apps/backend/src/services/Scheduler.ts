import {
  AUTO_MERGE_LABEL,
  AUTOPILOT_LABEL,
  BOARD_ASSIGNEE_ID,
  type Issue,
  type IssueStatus,
} from "@gothenburg/protocol"
import type { Repos } from "./Repos.js"
import { deliverRoot } from "./delivery.js"

const isResolved = (s: IssueStatus): boolean => s === "done" || s === "cancelled"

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

export type OrchestrationEffort = {
  /** Total worker runs across the root + all children. */
  runs: number
  /** Total tool calls across those runs. */
  toolCalls: number
  /** Summed wall-clock of finished runs, in ms. */
  durationMs: number
  /** Summed dollar cost (0 until an ACP adapter surfaces tokens). */
  cost: number
}

export type OrchestrationStatus = {
  rootId: string
  total: number
  byStatus: Record<IssueStatus, number>
  inFlight: number
  ready: number
  blocked: number
  effort: OrchestrationEffort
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
  /**
   * Optional hook fired when a parent's merge gate opens (notify mode). If it
   * handles the merge (returns true) — e.g. by launching an orchestrator
   * aggregation run that will post the MergeProposal itself — the scheduler
   * skips the built-in compiled-summary proposal. Returns false → fall back.
   */
  private onMergeReady: ((companyId: string, parent: Issue) => boolean) | null = null
  /**
   * Optional hook fired when a card exhausts its retries. If it handles the
   * recovery (returns true) — e.g. by launching an orchestrator/CEO run that
   * fixes, replans, or reassigns the card — the scheduler skips human
   * escalation. Returns false → escalate to the human board.
   */
  private onRecover: ((companyId: string, card: Issue, error: string | null) => boolean) | null = null
  /**
   * Optional hook fired before a completed card with acceptance criteria
   * auto-advances to `done`. If it launches a verifier run (returns that run's
   * id), the card stays `in_review` until the verifier calls back via
   * `applyVerification`. Returns null → skip verification (advance as before).
   */
  private onVerify:
    | ((companyId: string, card: Issue, criteria: string) => string | null)
    | null = null
  /** rootIssueId → companyId for every active orchestration. */
  private active = new Map<string, string>()
  /** Reentrancy guard so a settle-triggered tick can't recurse into itself. */
  private ticking = new Set<string>()
  private maxConcurrency: number
  private autoAdvanceReview: boolean
  private maxRetries: number
  private maxRecoveries: number
  private maxRuns: number
  /** issueId → failed-run attempts so far (in-memory; resets on restart). */
  private retries = new Map<string, number>()
  /** issueId → CEO-recovery attempts so far. */
  private recoveries = new Map<string, number>()
  /** issueId → acceptance-verification attempts so far (bounds the gate). */
  private verifications = new Map<string, number>()
  /** Run ids that are acceptance-verifier runs (so their settle is handled specially). */
  private verifierRuns = new Set<string>()
  private maxVerifications: number
  /** rootId → cumulative worker runs started for that orchestration. */
  private runCounts = new Map<string, number>()
  /** rootIds whose budget-cap escalation has already been logged (log once). */
  private capLogged = new Set<string>()
  private timer: ReturnType<typeof setInterval> | null = null

  constructor(
    private repos: Repos,
    opts: {
      maxConcurrency?: number
      autoAdvanceReview?: boolean
      maxRetries?: number
      maxRecoveries?: number
      maxRuns?: number
      maxVerifications?: number
    } = {}
  ) {
    this.maxConcurrency = Math.max(1, opts.maxConcurrency ?? 4)
    // M1 has no human review/merge gate, so a completed card advances straight
    // to `done` and its dependents unblock. M4 introduces the merge gate and
    // sets this false, parking completed cards at `in_review` for human sign-off.
    this.autoAdvanceReview = opts.autoAdvanceReview ?? true
    // M5 failure policy: a failed card is retried this many times before being
    // escalated to the human board.
    this.maxRetries = Math.max(0, opts.maxRetries ?? 1)
    // After retries are exhausted, ask the orchestrator/CEO to recover this many
    // times before escalating to a human.
    this.maxRecoveries = Math.max(0, opts.maxRecoveries ?? 1)
    // M5 budget: ACP doesn't surface tokens, so we cap cumulative worker runs
    // per orchestration as a runaway backstop. Hitting it halts new starts and
    // escalates to the human instead of silently looping.
    this.maxRuns = Math.max(1, opts.maxRuns ?? 200)
    // Acceptance-criteria gate: how many times a card may be sent back for
    // independent verification before the scheduler stops gating and accepts
    // a clean completion. Keeps the verify→rework cycle bounded.
    this.maxVerifications = Math.max(0, opts.maxVerifications ?? 1)
  }

  /** Wire the production run-starter. Until called, ticks are no-ops. */
  configure(starter: RunStarter): void {
    this.starter = starter
  }

  /** Wire the merge-gate handler (see `onMergeReady`). Optional. */
  configureMergeHandler(fn: (companyId: string, parent: Issue) => boolean): void {
    this.onMergeReady = fn
  }

  /** Wire the failure-recovery handler (see `onRecover`). Optional. */
  configureRecoveryHandler(fn: (companyId: string, card: Issue, error: string | null) => boolean): void {
    this.onRecover = fn
  }

  /** Wire the acceptance-verification handler (see `onVerify`). Optional. */
  configureVerificationHandler(
    fn: (companyId: string, card: Issue, criteria: string) => string | null
  ): void {
    this.onVerify = fn
  }

  /**
   * The acceptance criteria carried by a card, or null. It's appended to the
   * issue description at plan fan-out as `Acceptance criteria: …`.
   */
  acceptanceCriteria(issue: Issue): string | null {
    const m = issue.description.match(/Acceptance criteria:\s*([\s\S]+)$/)
    const text = m?.[1]?.trim()
    return text ? text : null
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
      const used = this.runCounts.get(rootId) ?? 0
      if (used >= this.maxRuns) {
        this.logBudgetCap(companyId, rootId, used)
        return startedRunIds
      }
      let slots = this.maxConcurrency - this.inFlightCount(companyId, rootId)
      if (slots <= 0) return startedRunIds

      for (const card of this.findReady(companyId, rootId)) {
        if (slots <= 0) break
        if (used + startedRunIds.length >= this.maxRuns) {
          this.logBudgetCap(companyId, rootId, used + startedRunIds.length)
          break
        }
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
      if (startedRunIds.length > 0) this.runCounts.set(rootId, used + startedRunIds.length)
      return startedRunIds
    } finally {
      this.ticking.delete(rootId)
    }
  }

  /** Escalate (once) when an orchestration exhausts its run budget. */
  private logBudgetCap(companyId: string, rootId: string, used: number): void {
    if (this.capLogged.has(rootId)) return
    this.capLogged.add(rootId)
    const root = this.repos.issues.get(rootId)
    this.repos.activity.create({
      companyId,
      actorId: "system",
      actorType: "system",
      actorName: "Scheduler",
      action: `paused: run budget reached (${used}/${this.maxRuns}) — needs human review`,
      targetType: "issue",
      targetId: rootId,
      targetName: root?.identifier ?? rootId,
    })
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

    // A verifier run finished. Its verdict (if any) was already applied via
    // `applyVerification`, so don't treat this like a fresh work completion
    // (which would loop back into verification). If the verifier never rendered
    // a verdict (e.g. it stopped without calling submit_verification), accept
    // the underlying work so the card doesn't get stuck mid-review.
    if (this.verifierRuns.has(runId)) {
      this.verifierRuns.delete(runId)
      if (issue.status === "in_review" || issue.status === "in_progress") {
        this.repos.issues.update(issue.id, { status: "done" })
      }
      this.tick(issue.parentId)
      this.propagateCompletion(issue.companyId, issue.parentId)
      return
    }

    // Failure policy (M5): retry a failed worker a bounded number of times, then
    // escalate to the human board. Don't advance/propagate on failure.
    if (run.status === "failed") {
      this.handleFailure(issue, run.agentId, run.errorMessage ?? null)
      return
    }
    // A successful (or cancelled) run clears any prior failure/recovery counts.
    this.retries.delete(issue.id)
    this.recoveries.delete(issue.id)
    // The pool already moved a successfully-completed card `in_progress → in_review`.
    if (this.autoAdvanceReview && run.status === "completed" && issue.status === "in_review") {
      // Acceptance gate: if the card declared acceptance criteria and a verifier
      // is wired, send it for an independent check instead of auto-advancing.
      // The card stays `in_review` until the verifier calls `applyVerification`.
      const criteria = this.acceptanceCriteria(issue)
      const attempts = this.verifications.get(issue.id) ?? 0
      if (criteria && this.onVerify && attempts < this.maxVerifications) {
        this.verifications.set(issue.id, attempts + 1)
        const verifierRunId = this.onVerify(issue.companyId, issue, criteria)
        if (verifierRunId) {
          this.verifierRuns.add(verifierRunId)
          // Leave the card in_review; verification is in flight. Re-tick the
          // parent so unrelated ready siblings still progress, but don't
          // propagate — this card isn't resolved yet.
          this.tick(issue.parentId)
          return
        }
      }
      // No criteria / no verifier / budget spent → advance so dependents unblock.
      this.repos.issues.update(issue.id, { status: "done" })
    }
    this.tick(issue.parentId)
    // Control returns to the parent: if every sibling is now resolved, apply the
    // parent's completion behavior (auto-complete or open a merge gate), bubbling
    // up the ancestor chain.
    this.propagateCompletion(issue.companyId, issue.parentId)
  }

  /**
   * Apply an acceptance-verification verdict for a card (called by the verifier
   * via the API). `met` → mark the card done and unblock dependents. Not met →
   * record the reason and escalate the card to the human board as an unmet
   * blocker, so downstream work stays gated rather than building on unmet work.
   */
  applyVerification(companyId: string, issueId: string, met: boolean, reason: string): boolean {
    const issue = this.repos.issues.get(issueId)
    if (!issue || issue.companyId !== companyId) return false
    if (issue.status === "done" || issue.status === "cancelled") return false

    this.repos.messages.create({
      issueId: issue.id,
      authorId: "system",
      authorType: "system",
      content: met
        ? `✅ Acceptance check passed. ${reason}`.trim()
        : `⛔ Acceptance check failed — sent back to the board. ${reason}`.trim(),
    })
    this.repos.activity.create({
      companyId,
      actorId: "system",
      actorType: "system",
      actorName: "Verifier",
      action: met ? "verified acceptance criteria for" : "rejected (acceptance criteria unmet) for",
      targetType: "issue",
      targetId: issue.id,
      targetName: issue.identifier,
    })

    if (met) {
      this.repos.issues.update(issue.id, { status: "done" })
      if (issue.parentId && this.active.has(issue.parentId)) {
        this.tick(issue.parentId)
        this.propagateCompletion(companyId, issue.parentId)
      }
    } else {
      // Re-queue as a human-board blocker (the scheduler won't auto-run it),
      // leaving downstream cards gated until a human acts.
      this.repos.issues.update(issue.id, { status: "todo", assigneeIds: [BOARD_ASSIGNEE_ID] })
      if (issue.parentId && this.active.has(issue.parentId)) this.tick(issue.parentId)
    }
    return true
  }

  /**
   * A worker run failed. Clear the agent's error so it can be reused, then either
   * re-queue the card for another attempt (under the retry ceiling) or escalate
   * it to the human board — reassigning it to `human-board` and leaving it as an
   * unsatisfied blocker so downstream work stays gated until a human intervenes.
   */
  private handleFailure(issue: Issue, agentId: string | null, error: string | null): void {
    if (agentId) this.repos.agents.setStatus(agentId, "idle")
    const log = (action: string) =>
      this.repos.activity.create({
        companyId: issue.companyId,
        actorId: "system",
        actorType: "system",
        actorName: "Scheduler",
        action,
        targetType: "issue",
        targetId: issue.id,
        targetName: issue.identifier,
      })

    // 1) Retry the same worker a bounded number of times.
    const attempts = this.retries.get(issue.id) ?? 0
    if (attempts < this.maxRetries) {
      this.retries.set(issue.id, attempts + 1)
      this.repos.issues.update(issue.id, { status: "todo" }) // re-queue for the scheduler
      log(`retrying after failure (attempt ${attempts + 1}/${this.maxRetries})`)
      if (issue.parentId && this.active.has(issue.parentId)) this.tick(issue.parentId)
      return
    }

    // 2) Retries exhausted → ask the orchestrator/CEO to recover (fix / replan /
    //    reassign) a bounded number of times before involving a human.
    const recoveries = this.recoveries.get(issue.id) ?? 0
    if (recoveries < this.maxRecoveries && this.onRecover) {
      this.recoveries.set(issue.id, recoveries + 1)
      this.retries.delete(issue.id) // a recovery run gets a fresh retry budget
      const handled = this.onRecover(issue.companyId, issue, error)
      if (handled) {
        log(`failed ${this.maxRetries + 1}× — handed to the orchestrator to recover`)
        return
      }
    }

    // 3) No (more) autonomous recovery → escalate to the human board, re-queued
    //    as a blocker (the scheduler won't auto-run a human-board card).
    this.retries.delete(issue.id)
    this.repos.issues.update(issue.id, { status: "todo", assigneeIds: [BOARD_ASSIGNEE_ID] })
    log(`escalated to the board after exhausting retries${this.onRecover ? " and recovery" : ""}`)
  }

  /**
   * Walk up from `parentId`: for each ancestor whose children are ALL resolved,
   * either auto-complete it (when it carries the `auto-merge` label) and continue
   * up, or park it at `in_review` with a pending MergeProposal (the human gate)
   * and stop. Re-arms the relevant orchestration tick when an ancestor completes,
   * since downstream cards may have been blocked on it.
   */
  propagateCompletion(companyId: string, parentId: string | null): void {
    let pid = parentId
    while (pid) {
      const parent: Issue | null = this.repos.issues.get(pid)
      if (!parent || isResolved(parent.status)) break
      const children = this.repos.issues.list(companyId, { parentId: pid })
      if (children.length === 0) break
      if (!children.every((c) => isResolved(c.status))) break

      // Auto-complete if the card opts in by label, or the company default does.
      const mode = this.repos.companySettings.getAutonomyMode(companyId)
      const autoComplete =
        parent.labels.includes(AUTO_MERGE_LABEL) ||
        parent.labels.includes(AUTOPILOT_LABEL) ||
        mode === "auto-merge" ||
        mode === "autopilot"
      if (autoComplete) {
        this.repos.issues.update(parent.id, { status: "done" })
        // If this is the orchestration root, package the final delivery.
        if (this.active.has(parent.id)) deliverRoot(this.repos, companyId, parent.id)
        if (parent.parentId && this.active.has(parent.parentId)) this.tick(parent.parentId)
        pid = parent.parentId // bubble the completion up
        continue
      }

      // Notify mode (default): open the merge gate once.
      if (parent.status !== "in_review") this.repos.issues.update(parent.id, { status: "in_review" })
      if (!this.repos.mergeProposals.pendingForRoot(parent.id)) {
        // Prefer an orchestrator aggregation run (LLM summary); fall back to a
        // deterministic compiled summary when no handler claims it.
        const handled = this.onMergeReady?.(companyId, parent) ?? false
        if (!handled) {
          this.repos.mergeProposals.create({
            companyId,
            rootIssueId: parent.id,
            proposedByAgentId: null,
            summary: this.compileSummary(parent, children),
            childIssueIds: children.map((c) => c.id),
          })
        }
      }
      break
    }
  }

  /** Deterministic integration summary (the LLM aggregation run can replace this). */
  private compileSummary(parent: Issue, children: ReadonlyArray<Issue>): string {
    const lines = children.map((c) => `- ${c.identifier} ${c.title} — ${c.status}`)
    const done = children.filter((c) => c.status === "done").length
    return `All ${children.length} sub-tasks of ${parent.identifier} resolved (${done} done). Review and approve to close ${parent.identifier}.\n\n${lines.join("\n")}`
  }

  /** Aggregate counts for an orchestration, for the status endpoint / board. */
  status(companyId: string, rootId: string): OrchestrationStatus {
    const children = this.repos.issues.list(companyId, { parentId: rootId })
    const byStatus = Object.fromEntries(STATUS_KEYS.map((s) => [s, 0])) as Record<
      IssueStatus,
      number
    >
    for (const child of children) byStatus[child.status]++

    // Effort roll-up across the root + every child. Tokens/cost stay 0 until an
    // ACP adapter surfaces usage; runs/tool-calls/duration are real today.
    const effort: OrchestrationEffort = { runs: 0, toolCalls: 0, durationMs: 0, cost: 0 }
    for (const id of [rootId, ...children.map((c) => c.id)]) {
      for (const run of this.repos.runs.list({ issueId: id })) {
        effort.runs++
        effort.toolCalls += run.toolCallCount || 0
        // cost is not tracked per-run yet; effort.cost stays 0 until usage lands.
        if (run.startedAt && run.endedAt) {
          effort.durationMs += Math.max(0, Date.parse(run.endedAt) - Date.parse(run.startedAt))
        }
      }
    }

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
      effort,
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
