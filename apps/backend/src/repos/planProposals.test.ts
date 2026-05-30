import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { openDatabase } from "../db/schema.js"
import { buildRepos } from "../services/Repos.js"

function withRepos<T>(fn: (ctx: { repos: ReturnType<typeof buildRepos>; companyId: string }) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "gothenburg-plan-"))
  const db = openDatabase(join(dir, "db.sqlite"))
  const companyId = `comp_${Math.random().toString(36).slice(2, 8)}`
  db.prepare(
    `INSERT INTO companies (id, name, slug, mission, logo_url, created_at) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(companyId, "Test Co", `T${Math.random().toString(36).slice(2, 5)}`, null, null, new Date().toISOString())
  const repos = buildRepos(db)
  try {
    return fn({ repos, companyId })
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

describe("planProposalRepo", () => {
  it("round-trips nodes/edges and filters by status + root", () =>
    withRepos(({ repos, companyId }) => {
      const root = repos.issues.create({ companyId, title: "Root", status: "in_progress" })
      const created = repos.planProposals.create({
        companyId,
        rootIssueId: root.id,
        proposedByAgentId: null,
        nodes: [
          { title: "A", description: "scaffold", suggestedAssigneeId: null },
          { title: "B", suggestedAssigneeId: "agent_x" },
        ],
        edges: [{ fromIndex: 0, toIndex: 1 }],
        rationale: "split FE/BE",
      })

      expect(created.status).toBe("pending")
      expect(created.nodes).toHaveLength(2)
      expect(created.nodes[0]).toMatchObject({ title: "A", description: "scaffold" })
      expect(created.edges).toEqual([{ fromIndex: 0, toIndex: 1 }])

      // list filters
      expect(repos.planProposals.list(companyId, { status: "pending" }).map((p) => p.id)).toEqual([
        created.id,
      ])
      expect(repos.planProposals.list(companyId, { rootIssueId: root.id })).toHaveLength(1)
      expect(repos.planProposals.list(companyId, { status: "approved" })).toHaveLength(0)

      // setStatus with a rejection note
      const rejected = repos.planProposals.setStatus(created.id, "rejected", "human-board", "too coarse")!
      expect(rejected.status).toBe("rejected")
      expect(rejected.rejectionNote).toBe("too coarse")
      expect(rejected.decidedBy).toBe("human-board")
      expect(rejected.decidedAt).toBeTruthy()
    }))
})
