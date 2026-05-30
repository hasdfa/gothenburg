import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import Database from "better-sqlite3"
import { describe, expect, it } from "vitest"
import { openDatabase } from "../db/schema.js"
import { buildRepos } from "../services/Repos.js"

function seedTestCompany(db: ReturnType<typeof openDatabase>): string {
  const id = `comp_test_${Math.random().toString(36).slice(2, 8)}`
  const now = new Date().toISOString()
  db.prepare(
    `INSERT INTO companies (id, name, slug, mission, logo_url, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, "Test Co", "TST", null, null, now)
  return id
}

function withRepos<T>(fn: (ctx: ReturnType<typeof makeRepos>) => T): T {
  const ctx = makeRepos()
  try {
    return fn(ctx)
  } finally {
    ctx.db.close()
    rmSync(ctx.dir, { recursive: true, force: true })
  }
}

function makeRepos() {
  const dir = mkdtempSync(join(tmpdir(), "gothenburg-backend-"))
  const db = openDatabase(join(dir, "db.sqlite"))
  const companyId = seedTestCompany(db)
  const repos = buildRepos(db)
  return { db, dir, companyId, repos }
}

describe("issue workbench repository behavior", () => {
  it("migrates pre-rank issue tables before creating rank indexes", () => {
    const dir = mkdtempSync(join(tmpdir(), "gothenburg-old-db-"))
    const dbPath = join(dir, "db.sqlite")
    const old = new Database(dbPath)
    old.exec(`
      CREATE TABLE companies (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        mission TEXT,
        logo_url TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE issues (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        identifier TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'backlog',
        priority TEXT NOT NULL DEFAULT 'medium',
        assignee_ids_json TEXT NOT NULL DEFAULT '[]',
        project_id TEXT,
        parent_id TEXT,
        labels_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO companies (id, name, slug, mission, logo_url, created_at)
      VALUES ('comp_old', 'Old Co', 'OLD', NULL, NULL, '2026-05-09T00:00:00.000Z');
      INSERT INTO issues (id, company_id, identifier, title, created_at, updated_at)
      VALUES ('iss_old', 'comp_old', 'OLD-1', 'Old issue', '2026-05-09T00:00:00.000Z', '2026-05-09T00:00:00.000Z');
    `)
    old.close()

    const migrated = openDatabase(dbPath)
    try {
      const row = migrated.prepare("SELECT rank, archived_at FROM issues WHERE id = ?").get("iss_old") as any
      expect(row.rank).toBe(1000)
      expect(row.archived_at).toBeNull()
    } finally {
      migrated.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it("assigns ranks, reorders across statuses, and maintains lifecycle timestamps", () =>
    withRepos(({ repos, companyId }) => {
      const first = repos.issues.create({ companyId, title: "First" })
      const second = repos.issues.create({ companyId, title: "Second" })

      expect(first.rank).toBe(1000)
      expect(second.rank).toBe(2000)

      const reordered = repos.issues.reorder("todo", [second.id, first.id])
      expect(reordered.map((issue) => [issue.identifier, issue.status, issue.rank])).toEqual([
        [second.identifier, "todo", 1000],
        [first.identifier, "todo", 2000],
      ])

      const started = repos.issues.update(first.id, { status: "in_progress" })!
      expect(started.startedAt).toBeTruthy()
      expect(started.completedAt).toBeNull()

      const completed = repos.issues.update(first.id, { status: "done" })!
      expect(completed.completedAt).toBeTruthy()

      const reopened = repos.issues.update(first.id, { status: "todo" })!
      expect(reopened.completedAt).toBeNull()
      expect(reopened.startedAt).toBe(started.startedAt)
    }))

  it("filters archived, due, running, and blocked issues", () =>
    withRepos(({ repos, companyId }) => {
      const agent = repos.agents.create({ companyId, name: "Ada", role: "Engineer" })
      const blocker = repos.issues.create({ companyId, title: "Blocker" })
      const blocked = repos.issues.create({
        companyId,
        title: "Blocked",
        dueDate: "2000-01-01",
      })
      const archived = repos.issues.create({ companyId, title: "Archived" })
      repos.issues.update(archived.id, { archivedAt: "2026-05-09T00:00:00.000Z" })
      repos.issueRelations.create(companyId, blocker.id, blocked.id, "blocks")
      repos.runs.create({ agentId: agent.id, issueId: blocked.id })

      expect(repos.issues.list(companyId).map((issue) => issue.id)).not.toContain(archived.id)
      expect(repos.issues.list(companyId, { archived: "only" }).map((issue) => issue.id)).toEqual([
        archived.id,
      ])
      expect(repos.issues.list(companyId, { due: "overdue" }).map((issue) => issue.id)).toContain(
        blocked.id
      )
      expect(repos.issues.list(companyId, { running: true }).map((issue) => issue.id)).toEqual([
        blocked.id,
      ])
      expect(repos.issues.list(companyId, { blocked: true }).map((issue) => issue.id)).toEqual([
        blocked.id,
      ])
    }))

  it("bulk-updates assignees, labels, status, and archive state", () =>
    withRepos(({ repos, companyId }) => {
      const agent = repos.agents.create({ companyId, name: "Grace", role: "Reviewer" })
      const first = repos.issues.create({ companyId, title: "First", labels: ["old"] })
      const second = repos.issues.create({ companyId, title: "Second" })

      const updated = repos.issues.bulkUpdate([first.id, second.id], {
        patch: { status: "todo" },
        addAssigneeIds: [agent.id],
        addLabels: ["new"],
        removeLabels: ["old"],
        archive: true,
      })

      expect(updated).toHaveLength(2)
      for (const issue of updated) {
        expect(issue.status).toBe("todo")
        expect(issue.assigneeIds).toEqual([agent.id])
        expect(issue.labels).toEqual(["new"])
        expect(issue.archivedAt).toBeTruthy()
      }
    }))

  it("normalizes relations and duplicates core issue fields only", () =>
    withRepos(({ repos, companyId }) => {
      const source = repos.issues.create({
        companyId,
        title: "Source",
        description: "Body",
        labels: ["ux"],
        estimate: 5,
      })
      const target = repos.issues.create({ companyId, title: "Target" })

      const self = repos.issueRelations.create(companyId, source.id, source.id, "blocks")
      expect(self.ok).toBe(false)

      const relation = repos.issueRelations.create(companyId, source.id, target.id, "blocked_by")
      expect(relation.ok).toBe(true)
      expect(repos.issueRelations.listResolved(source.id)[0].type).toBe("blocked_by")
      expect(repos.issueRelations.listResolved(target.id)[0].type).toBe("blocks")

      const duplicate = repos.issues.duplicate(source.id)!
      expect(duplicate.title).toBe("Source copy")
      expect(duplicate.description).toBe("Body")
      expect(duplicate.labels).toEqual(["ux"])
      expect(duplicate.estimate).toBe(5)
      expect(repos.issueRelations.listResolved(duplicate.id)).toEqual([])
    }))
})
