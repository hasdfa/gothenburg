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
})
