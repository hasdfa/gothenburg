import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { openDatabase } from "../db/schema.js"
import { buildRepos } from "./Repos.js"
import { Scheduler, type RunStarter } from "./Scheduler.js"

function seedTestCompany(db: ReturnType<typeof openDatabase>): string {
  const id = `comp_test_${Math.random().toString(36).slice(2, 8)}`
  const now = new Date().toISOString()
  db.prepare(
    `INSERT INTO companies (id, name, slug, mission, logo_url, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, "Test Co", `T${Math.random().toString(36).slice(2, 5)}`, null, null, now)
  return id
}

function makeCtx() {
  const dir = mkdtempSync(join(tmpdir(), "gothenburg-scheduler-"))
  const db = openDatabase(join(dir, "db.sqlite"))
  const companyId = seedTestCompany(db)
  const repos = buildRepos(db)

  // Stub run-starter that mimics the side effects of the real auto-run path:
  // it refuses cards that aren't `todo` or whose agent is already running, and
  // on success flips the card to `in_progress`, marks the agent running, and
  // creates a running Run (so the `running` in-flight count sees it).
  const startCalls: Array<{ agentId: string; issueId: string }> = []
  const starter: RunStarter = (_companyId, agentId, issueId) => {
    const issue = repos.issues.get(issueId)
    if (!issue || issue.status !== "todo") return { ok: false, code: "not_eligible_status" }
    const agent = repos.agents.get(agentId)
    if (agent && agent.status === "running") return { ok: false, code: "busy" }
    startCalls.push({ agentId, issueId })
    repos.issues.update(issueId, { status: "in_progress" })
    repos.agents.setStatus(agentId, "running")
    const run = repos.runs.create({ agentId, issueId })
    return { ok: true, runId: run.id }
  }

  // Mimic AcpClientPool's successful-completion path, then hand off to the
  // scheduler exactly as the pool's onSettled hook would.
  const complete = (scheduler: Scheduler, runId: string) => {
    const run = repos.runs.get(runId)!
    repos.runs.finish(runId, "completed", "end_turn", null)
    repos.agents.setStatus(run.agentId, "idle")
    const issue = repos.issues.get(run.issueId)!
    if (issue.status === "in_progress") repos.issues.update(issue.id, { status: "in_review" })
    scheduler.handleSettled(runId)
  }

  const cleanup = () => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }

  return { repos, companyId, starter, startCalls, complete, cleanup }
}

function withCtx(fn: (ctx: ReturnType<typeof makeCtx>) => void): void {
  const ctx = makeCtx()
  try {
    fn(ctx)
  } finally {
    ctx.cleanup()
  }
}

describe("Scheduler — board-as-state-machine (M1)", () => {
  it("T1.1 findReady returns only unblocked todo children, and re-opens as blockers resolve", () =>
    withCtx(({ repos, companyId }) => {
      const root = repos.issues.create({ companyId, title: "Root", status: "in_progress" })
      const a = repos.issues.create({ companyId, title: "A", status: "todo", parentId: root.id })
      const b = repos.issues.create({ companyId, title: "B", status: "todo", parentId: root.id })
      const c = repos.issues.create({ companyId, title: "C", status: "todo", parentId: root.id })
      // A blocks B, B blocks C  →  chain A → B → C
      repos.issueRelations.create(companyId, a.id, b.id, "blocks")
      repos.issueRelations.create(companyId, b.id, c.id, "blocks")

      const scheduler = new Scheduler(repos)

      expect(scheduler.findReady(companyId, root.id).map((i) => i.id)).toEqual([a.id])

      repos.issues.update(a.id, { status: "done" })
      expect(scheduler.findReady(companyId, root.id).map((i) => i.id)).toEqual([b.id])

      repos.issues.update(b.id, { status: "done" })
      expect(scheduler.findReady(companyId, root.id).map((i) => i.id)).toEqual([c.id])
    }))

  it("T1.4 respects the concurrency cap, then starts more as runs finish", () =>
    withCtx(({ repos, companyId, starter, startCalls, complete }) => {
      const root = repos.issues.create({ companyId, title: "Root", status: "in_progress" })
      // 6 independent ready cards, each with its own worker so the cap is the
      // only limiter (not the per-agent busy guard).
      for (let i = 0; i < 6; i++) {
        const worker = repos.agents.create({ companyId, name: `W${i}`, role: "Engineer" })
        repos.issues.create({
          companyId,
          title: `Card ${i}`,
          status: "todo",
          parentId: root.id,
          assigneeIds: [worker.id],
        })
      }

      const scheduler = new Scheduler(repos, { maxConcurrency: 2 })
      scheduler.configure(starter)
      scheduler.start(companyId, root.id)

      expect(startCalls).toHaveLength(2)
      expect(scheduler.inFlightCount(companyId, root.id)).toBe(2)
      expect(repos.issues.list(companyId, { parentId: root.id, status: ["todo"] })).toHaveLength(4)

      // One finishes → exactly one more starts; cap still holds.
      const firstRun = repos.runs.list({ companyId })[0]
      complete(scheduler, firstRun.id)
      expect(startCalls).toHaveLength(3)
      expect(scheduler.inFlightCount(companyId, root.id)).toBe(2)
    }))

  it("T1.5 ticks are idempotent — two ticks start a card only once", () =>
    withCtx(({ repos, companyId, starter, startCalls }) => {
      const root = repos.issues.create({ companyId, title: "Root", status: "in_progress" })
      const worker = repos.agents.create({ companyId, name: "Solo", role: "Engineer" })
      repos.issues.create({
        companyId,
        title: "Only card",
        status: "todo",
        parentId: root.id,
        assigneeIds: [worker.id],
      })

      const scheduler = new Scheduler(repos, { maxConcurrency: 4 })
      scheduler.configure(starter)
      scheduler.start(companyId, root.id) // first tick happens inside start()
      scheduler.tick(root.id) // second, explicit tick

      expect(startCalls).toHaveLength(1)
    }))

  it("cascades a full chain to done via handleSettled (auto-advance review off-gate)", () =>
    withCtx(({ repos, companyId, starter, startCalls, complete }) => {
      const root = repos.issues.create({ companyId, title: "Root", status: "in_progress" })
      const w1 = repos.agents.create({ companyId, name: "One", role: "Engineer" })
      const w2 = repos.agents.create({ companyId, name: "Two", role: "Engineer" })
      const first = repos.issues.create({
        companyId,
        title: "First",
        status: "todo",
        parentId: root.id,
        assigneeIds: [w1.id],
      })
      const second = repos.issues.create({
        companyId,
        title: "Second",
        status: "todo",
        parentId: root.id,
        assigneeIds: [w2.id],
      })
      repos.issueRelations.create(companyId, first.id, second.id, "blocks")

      const scheduler = new Scheduler(repos)
      scheduler.configure(starter)
      scheduler.start(companyId, root.id)

      // Only `first` is ready initially.
      expect(startCalls.map((c) => c.issueId)).toEqual([first.id])

      // Completing `first` should advance it to done and auto-start `second`.
      const firstRun = repos.runs.list({ companyId, issueId: first.id })[0]
      complete(scheduler, firstRun.id)

      expect(repos.issues.get(first.id)!.status).toBe("done")
      expect(startCalls.map((c) => c.issueId)).toEqual([first.id, second.id])

      const status = scheduler.status(companyId, root.id)
      expect(status.byStatus.done).toBe(1)
      expect(status.inFlight).toBe(1)
    }))

  it("T4.2 notify mode: all children done → parent in_review + a pending MergeProposal", () =>
    withCtx(({ repos, companyId }) => {
      const root = repos.issues.create({ companyId, title: "Root", status: "in_progress" })
      const c1 = repos.issues.create({ companyId, title: "C1", status: "done", parentId: root.id })
      const c2 = repos.issues.create({ companyId, title: "C2", status: "done", parentId: root.id })

      const scheduler = new Scheduler(repos)
      scheduler.propagateCompletion(companyId, root.id)

      expect(repos.issues.get(root.id)!.status).toBe("in_review")
      const pending = repos.mergeProposals.list(companyId, { status: "pending", rootIssueId: root.id })
      expect(pending).toHaveLength(1)
      expect([...pending[0].childIssueIds].sort()).toEqual([c1.id, c2.id].sort())

      // Idempotent: a second pass doesn't create a duplicate proposal.
      scheduler.propagateCompletion(companyId, root.id)
      expect(repos.mergeProposals.list(companyId, { status: "pending", rootIssueId: root.id })).toHaveLength(1)
    }))

  it("T4.2 auto-merge label: parent auto-completes with no proposal", () =>
    withCtx(({ repos, companyId }) => {
      const root = repos.issues.create({
        companyId,
        title: "Root",
        status: "in_progress",
        labels: ["auto-merge"],
      })
      repos.issues.create({ companyId, title: "C1", status: "done", parentId: root.id })
      repos.issues.create({ companyId, title: "C2", status: "done", parentId: root.id })

      new Scheduler(repos).propagateCompletion(companyId, root.id)

      expect(repos.issues.get(root.id)!.status).toBe("done")
      expect(repos.mergeProposals.list(companyId, { rootIssueId: root.id })).toHaveLength(0)
    }))

  it("T4.2 does nothing while a sibling is still unresolved", () =>
    withCtx(({ repos, companyId }) => {
      const root = repos.issues.create({ companyId, title: "Root", status: "in_progress" })
      repos.issues.create({ companyId, title: "C1", status: "done", parentId: root.id })
      repos.issues.create({ companyId, title: "C2", status: "in_progress", parentId: root.id })

      new Scheduler(repos).propagateCompletion(companyId, root.id)

      expect(repos.issues.get(root.id)!.status).toBe("in_progress")
      expect(repos.mergeProposals.list(companyId, { rootIssueId: root.id })).toHaveLength(0)
    }))

  it("T4.2 bubbles up: auto-merge mid-parent completes, then grandparent opens its gate", () =>
    withCtx(({ repos, companyId }) => {
      const grand = repos.issues.create({ companyId, title: "Grand", status: "in_progress" })
      const mid = repos.issues.create({
        companyId,
        title: "Mid",
        status: "in_progress",
        parentId: grand.id,
        labels: ["auto-merge"],
      })
      repos.issues.create({ companyId, title: "Leaf1", status: "done", parentId: mid.id })
      repos.issues.create({ companyId, title: "Leaf2", status: "done", parentId: mid.id })

      new Scheduler(repos).propagateCompletion(companyId, mid.id)

      expect(repos.issues.get(mid.id)!.status).toBe("done") // auto-completed
      expect(repos.issues.get(grand.id)!.status).toBe("in_review") // gate opened upstream
      expect(repos.mergeProposals.list(companyId, { status: "pending", rootIssueId: grand.id })).toHaveLength(1)
    }))

  it("T5.1 retries a failed worker once, then escalates to the human board", () =>
    withCtx(({ repos, companyId, starter, startCalls }) => {
      const root = repos.issues.create({ companyId, title: "Root", status: "in_progress" })
      const worker = repos.agents.create({ companyId, name: "W", role: "Engineer" })
      const card = repos.issues.create({
        companyId,
        title: "Flaky card",
        status: "todo",
        parentId: root.id,
        assigneeIds: [worker.id],
      })

      const scheduler = new Scheduler(repos, { maxRetries: 1 })
      scheduler.configure(starter)
      scheduler.start(companyId, root.id)
      expect(startCalls).toHaveLength(1)
      expect(repos.issues.get(card.id)!.status).toBe("in_progress")

      const failLatest = () => {
        const run = repos.runs.list({ companyId, issueId: card.id }).find((r) => r.status === "running")!
        repos.runs.finish(run.id, "failed", null, "boom")
        scheduler.handleSettled(run.id)
      }

      failLatest() // failure #1 → retry
      expect(startCalls).toHaveLength(2)
      expect(repos.issues.get(card.id)!.status).toBe("in_progress")
      expect(repos.agents.get(worker.id)!.status).toBe("running")

      failLatest() // failure #2 → escalate (no further retry)
      expect(startCalls).toHaveLength(2)
      const escalated = repos.issues.get(card.id)!
      expect(escalated.status).toBe("todo")
      expect(escalated.assigneeIds).toEqual(["human-board"])
      expect(repos.agents.get(worker.id)!.status).toBe("idle")
    }))

  it("T5.1 maxRetries=0 escalates on the first failure", () =>
    withCtx(({ repos, companyId, starter, startCalls }) => {
      const root = repos.issues.create({ companyId, title: "Root", status: "in_progress" })
      const worker = repos.agents.create({ companyId, name: "W", role: "Engineer" })
      const card = repos.issues.create({
        companyId,
        title: "Card",
        status: "todo",
        parentId: root.id,
        assigneeIds: [worker.id],
      })
      const scheduler = new Scheduler(repos, { maxRetries: 0 })
      scheduler.configure(starter)
      scheduler.start(companyId, root.id)
      const run = repos.runs.list({ companyId, issueId: card.id }).find((r) => r.status === "running")!
      repos.runs.finish(run.id, "failed", null, "boom")
      scheduler.handleSettled(run.id)

      expect(startCalls).toHaveLength(1) // no retry
      expect(repos.issues.get(card.id)!.assigneeIds).toEqual(["human-board"])
    }))

  it("CEO recovery: exhausted retries hand off to the orchestrator before escalating", () =>
    withCtx(({ repos, companyId, starter }) => {
      const root = repos.issues.create({ companyId, title: "Root", status: "in_progress" })
      const worker = repos.agents.create({ companyId, name: "W", role: "Engineer" })
      const card = repos.issues.create({
        companyId,
        title: "Flaky card",
        status: "todo",
        parentId: root.id,
        assigneeIds: [worker.id],
      })
      const recoverCalls: string[] = []
      const scheduler = new Scheduler(repos, { maxRetries: 0, maxRecoveries: 1 })
      scheduler.configure(starter)
      scheduler.configureRecoveryHandler((_c, c) => {
        recoverCalls.push(c.id)
        return true // pretend the CEO took over
      })
      scheduler.start(companyId, root.id)

      const fail = () => {
        const run = repos.runs.list({ companyId, issueId: card.id }).find((r) => r.status === "running")
        if (!run) return
        repos.runs.finish(run.id, "failed", null, "boom")
        scheduler.handleSettled(run.id)
      }

      fail() // retries=0 → straight to recovery
      expect(recoverCalls).toEqual([card.id]) // CEO recovery invoked
      expect(repos.issues.get(card.id)!.assigneeIds).toEqual([worker.id]) // NOT escalated to human yet

      // The recovery run also fails → recovery budget exhausted → escalate human.
      const recoveryRun = repos.runs.create({ agentId: worker.id, issueId: card.id })
      repos.runs.finish(recoveryRun.id, "failed", null, "boom again")
      scheduler.handleSettled(recoveryRun.id)
      expect(repos.issues.get(card.id)!.assigneeIds).toEqual(["human-board"]) // now escalated
    }))

  it("T5.2 caps cumulative runs per orchestration and escalates once", () =>
    withCtx(({ repos, companyId, starter, startCalls, complete }) => {
      const root = repos.issues.create({ companyId, title: "Root", status: "in_progress" })
      for (let i = 0; i < 5; i++) {
        const w = repos.agents.create({ companyId, name: `W${i}`, role: "Engineer" })
        repos.issues.create({
          companyId,
          title: `Card ${i}`,
          status: "todo",
          parentId: root.id,
          assigneeIds: [w.id],
        })
      }
      // High concurrency so the only limiter is the cumulative run budget.
      const scheduler = new Scheduler(repos, { maxConcurrency: 10, maxRuns: 2 })
      scheduler.configure(starter)
      scheduler.start(companyId, root.id)
      expect(startCalls).toHaveLength(2) // only the budget's worth started

      // Finishing those does NOT grant more runs — the cumulative cap holds.
      for (const run of repos.runs.list({ companyId })) complete(scheduler, run.id)
      expect(startCalls).toHaveLength(2)
      expect(repos.issues.list(companyId, { parentId: root.id, status: ["todo"] }).length).toBe(3)

      const acts = repos.activity.list(companyId, { targetId: root.id })
      expect(acts.some((a) => a.actorName === "Scheduler" && a.action.includes("run budget"))).toBe(true)
    }))
})

describe("Scheduler — acceptance-criteria verification gate", () => {
  const withCriteria = (text: string) => `Do the work.\n\nAcceptance criteria: ${text}`

  it("holds a completed card at in_review and invokes the verifier instead of auto-advancing", () =>
    withCtx(({ repos, companyId, starter, complete }) => {
      const root = repos.issues.create({ companyId, title: "Root", status: "in_progress" })
      const worker = repos.agents.create({ companyId, name: "W", role: "Engineer" })
      const card = repos.issues.create({
        companyId, title: "Build store", status: "todo", parentId: root.id,
        assigneeIds: [worker.id], description: withCriteria("A live store exists."),
      })

      const calls: string[] = []
      const scheduler = new Scheduler(repos, { maxVerifications: 1 })
      scheduler.configure(starter)
      scheduler.configureVerificationHandler((_c, c, criteria) => {
        calls.push(criteria)
        return repos.runs.create({ agentId: worker.id, issueId: c.id }).id
      })
      scheduler.start(companyId, root.id)
      complete(scheduler, repos.runs.list({ companyId })[0].id)

      expect(calls).toEqual(["A live store exists."])
      expect(repos.issues.get(card.id)!.status).toBe("in_review") // held, not done
    }))

  it("met verdict advances the card to done", () =>
    withCtx(({ repos, companyId }) => {
      const root = repos.issues.create({ companyId, title: "Root", status: "in_progress" })
      const card = repos.issues.create({
        companyId, title: "Research", status: "in_review", parentId: root.id,
        description: withCriteria("A blueprint exists."),
      })
      const scheduler = new Scheduler(repos)
      scheduler.start(companyId, root.id)
      expect(scheduler.applyVerification(companyId, card.id, true, "Blueprint present.")).toBe(true)
      expect(repos.issues.get(card.id)!.status).toBe("done")
    }))

  it("unmet verdict escalates the card to the human board as a blocker", () =>
    withCtx(({ repos, companyId }) => {
      const root = repos.issues.create({ companyId, title: "Root", status: "in_progress" })
      const card = repos.issues.create({
        companyId, title: "Build store", status: "in_review", parentId: root.id,
        description: withCriteria("A live store exists."),
      })
      const scheduler = new Scheduler(repos)
      scheduler.start(companyId, root.id)
      scheduler.applyVerification(companyId, card.id, false, "No store was created.")
      const after = repos.issues.get(card.id)!
      expect(after.status).toBe("todo")
      expect(after.assigneeIds).toContain("human-board")
      const msgs = repos.messages.listByIssue(card.id).filter((m) => m.authorType === "system")
      expect(msgs.some((m) => m.content.includes("Acceptance check failed"))).toBe(true)
    }))

  it("a card with no acceptance criteria auto-advances unchanged", () =>
    withCtx(({ repos, companyId, starter, complete }) => {
      const root = repos.issues.create({ companyId, title: "Root", status: "in_progress" })
      const worker = repos.agents.create({ companyId, name: "W", role: "Engineer" })
      const card = repos.issues.create({
        companyId, title: "Plain", status: "todo", parentId: root.id,
        assigneeIds: [worker.id], description: "Just do it.",
      })
      let verifierCalled = false
      const scheduler = new Scheduler(repos)
      scheduler.configure(starter)
      scheduler.configureVerificationHandler(() => { verifierCalled = true; return "x" })
      scheduler.start(companyId, root.id)
      complete(scheduler, repos.runs.list({ companyId })[0].id)

      expect(verifierCalled).toBe(false)
      expect(repos.issues.get(card.id)!.status).toBe("done")
    }))

  it("bounds the verify→rework cycle: once the budget is spent, a clean completion advances", () =>
    withCtx(({ repos, companyId, starter, complete }) => {
      const root = repos.issues.create({ companyId, title: "Root", status: "in_progress" })
      const worker = repos.agents.create({ companyId, name: "W", role: "Engineer" })
      const card = repos.issues.create({
        companyId, title: "Build store", status: "todo", parentId: root.id,
        assigneeIds: [worker.id], description: withCriteria("A live store exists."),
      })
      let verifyCount = 0
      const scheduler = new Scheduler(repos, { maxVerifications: 1 })
      scheduler.configure(starter)
      scheduler.configureVerificationHandler((_c, c) => {
        verifyCount++
        return repos.runs.create({ agentId: worker.id, issueId: c.id }).id
      })
      scheduler.start(companyId, root.id)
      complete(scheduler, repos.runs.list({ companyId })[0].id) // 1st completion → verifies
      expect(verifyCount).toBe(1)
      expect(repos.issues.get(card.id)!.status).toBe("in_review")

      // The card comes back for another clean completion. Budget is spent (1/1),
      // so it must NOT re-verify — it advances to done.
      repos.issues.update(card.id, { status: "in_progress" })
      const again = repos.runs.create({ agentId: worker.id, issueId: card.id })
      complete(scheduler, again.id)
      expect(verifyCount).toBe(1)
      expect(repos.issues.get(card.id)!.status).toBe("done")
    }))
})
