import type { DB } from "../db/schema.js"
import { mapIssue } from "../db/mappers.js"
import { now, randomId } from "../lib/ids.js"
import type {
  Issue,
  IssueStatus,
  Priority,
  IssueSortField,
  SortDirection,
} from "@gothenburg/protocol"

export type IssueCreate = {
  companyId: string
  title: string
  description?: string
  status?: IssueStatus
  priority?: Priority
  assigneeIds?: ReadonlyArray<string>
  projectId?: string | null
  parentId?: string | null
  labels?: string[]
  estimate?: number | null
  dueDate?: string | null
}

export type IssueUpdate = Partial<{
  title: string
  description: string
  status: IssueStatus
  priority: Priority
  rank: number
  assigneeIds: ReadonlyArray<string>
  projectId: string | null
  parentId: string | null
  labels: string[]
  estimate: number | null
  dueDate: string | null
  archivedAt: string | null
}>

export type IssueListFilter = {
  status?: ReadonlyArray<IssueStatus>
  priority?: ReadonlyArray<Priority>
  assigneeId?: string
  projectId?: string | null
  label?: string
  parentId?: string | null
  search?: string
  sort?: IssueSortField
  dir?: SortDirection
  archived?: "exclude" | "include" | "only"
  blocked?: boolean
  running?: boolean
  due?: "overdue" | "soon" | "none"
}

export type IssueBulkUpdate = {
  patch?: IssueUpdate
  addAssigneeIds?: ReadonlyArray<string>
  removeAssigneeIds?: ReadonlyArray<string>
  addLabels?: ReadonlyArray<string>
  removeLabels?: ReadonlyArray<string>
  archive?: boolean
}

const TERMINAL_STATUSES = new Set<IssueStatus>(["done", "cancelled"])

const nextIdentifier = (db: DB, companyId: string): string => {
  const company = db.prepare("SELECT slug FROM companies WHERE id = ?").get(companyId) as any
  const slug = company?.slug ?? "ISS"
  const count = (db
    .prepare("SELECT COUNT(*) as c FROM issues WHERE company_id = ?")
    .get(companyId) as any).c
  return `${slug}-${count + 1}`
}

const dedupe = (ids: ReadonlyArray<string>): string[] => Array.from(new Set(ids))

const normalizeEstimate = (estimate: number | null | undefined): number | null => {
  if (estimate == null) return null
  if (!Number.isFinite(estimate)) return null
  return Math.max(0, Math.round(estimate))
}

const PRIORITY_RANK_SQL = `CASE priority
  WHEN 'critical' THEN 1
  WHEN 'high' THEN 2
  WHEN 'medium' THEN 3
  WHEN 'low' THEN 4
  ELSE 5
END`

const buildOrderBy = (sort?: IssueSortField, dir?: SortDirection): string => {
  const direction = dir === "asc" ? "ASC" : "DESC"
  switch (sort) {
    case "priority":
      return `ORDER BY ${PRIORITY_RANK_SQL} ${direction}, rank ASC, created_at DESC`
    case "updated":
      return `ORDER BY updated_at ${direction}, rank ASC`
    case "identifier":
      return `ORDER BY identifier ${direction}`
    case "dueDate":
      return `ORDER BY due_date IS NULL ASC, due_date ${direction}, rank ASC`
    case "rank":
      return "ORDER BY status ASC, rank ASC, created_at ASC"
    case "created":
    default:
      return `ORDER BY created_at ${direction === "ASC" ? "ASC" : "DESC"}`
  }
}

const nextRank = (db: DB, companyId: string, status: IssueStatus): number => {
  const row = db
    .prepare("SELECT COALESCE(MAX(rank), 0) + 1000 AS rank FROM issues WHERE company_id = ? AND status = ?")
    .get(companyId, status) as { rank: number }
  return row.rank
}

const applyLifecycle = (current: Issue | null, next: Issue, ts: string): Issue => {
  const statusChanged = current ? current.status !== next.status : true
  if (!statusChanged) return next

  const shouldStart =
    next.status === "in_progress" || next.status === "in_review" || next.status === "done"
  const startedAt = shouldStart && !next.startedAt ? ts : next.startedAt
  const completedAt = next.status === "done" ? ts : current?.status === "done" ? null : next.completedAt
  const cancelledAt =
    next.status === "cancelled" ? ts : current?.status === "cancelled" ? null : next.cancelledAt

  return { ...next, startedAt, completedAt, cancelledAt }
}

export const issueRepo = (db: DB) => {
  const repo = {
    list(companyId: string, filter: IssueListFilter = {}): Issue[] {
      const where: string[] = ["company_id = ?"]
      const params: unknown[] = [companyId]

      const archiveFilter = filter.archived ?? "exclude"
      if (archiveFilter === "only") where.push("archived_at IS NOT NULL")
      else if (archiveFilter === "exclude") where.push("archived_at IS NULL")

      if (filter.status && filter.status.length > 0) {
        where.push(`status IN (${filter.status.map(() => "?").join(",")})`)
        params.push(...filter.status)
      }
      if (filter.priority && filter.priority.length > 0) {
        where.push(`priority IN (${filter.priority.map(() => "?").join(",")})`)
        params.push(...filter.priority)
      }
      if (filter.assigneeId) {
        if (filter.assigneeId === "none") {
          where.push("NOT EXISTS (SELECT 1 FROM json_each(assignee_ids_json))")
        } else {
          where.push("EXISTS (SELECT 1 FROM json_each(assignee_ids_json) WHERE value = ?)")
          params.push(filter.assigneeId)
        }
      }
      if (filter.projectId !== undefined) {
        if (filter.projectId === null) {
          where.push("project_id IS NULL")
        } else {
          where.push("project_id = ?")
          params.push(filter.projectId)
        }
      }
      if (filter.parentId !== undefined) {
        if (filter.parentId === null) {
          where.push("parent_id IS NULL")
        } else {
          where.push("parent_id = ?")
          params.push(filter.parentId)
        }
      }
      if (filter.label) {
        where.push("EXISTS (SELECT 1 FROM json_each(labels_json) WHERE value = ?)")
        params.push(filter.label)
      }
      if (filter.search) {
        where.push("(LOWER(title) LIKE ? OR LOWER(identifier) LIKE ? OR LOWER(description) LIKE ?)")
        const needle = `%${filter.search.toLowerCase()}%`
        params.push(needle, needle, needle)
      }
      if (filter.blocked !== undefined) {
        // An issue is "blocked" when at least one of its `blocks` predecessors is
        // still open. blocked:true → only blocked issues; blocked:false → only
        // unblocked (ready) issues — the scheduler's readiness query.
        const existence = filter.blocked ? "EXISTS" : "NOT EXISTS"
        where.push(
          `${existence} (
             SELECT 1
             FROM issue_relations ir
             JOIN issues blocker ON blocker.id = ir.source_issue_id
             WHERE ir.target_issue_id = issues.id
               AND ir.type = 'blocks'
               AND blocker.status NOT IN ('done', 'cancelled')
               AND blocker.archived_at IS NULL
           )`
        )
      }
      if (filter.running) {
        where.push(
          "EXISTS (SELECT 1 FROM runs WHERE runs.issue_id = issues.id AND runs.status = 'running')"
        )
      }
      if (filter.due === "overdue") {
        where.push("due_date IS NOT NULL AND due_date < date('now') AND status NOT IN ('done', 'cancelled')")
      } else if (filter.due === "soon") {
        where.push(
          "due_date IS NOT NULL AND due_date >= date('now') AND due_date <= date('now', '+7 days') AND status NOT IN ('done', 'cancelled')"
        )
      } else if (filter.due === "none") {
        where.push("due_date IS NULL")
      }

      const sql = `SELECT * FROM issues WHERE ${where.join(" AND ")} ${buildOrderBy(
        filter.sort,
        filter.dir
      )}`
      return (db.prepare(sql).all(...params) as any[]).map(mapIssue)
    },
    get(id: string): Issue | null {
      const row = db.prepare("SELECT * FROM issues WHERE id = ?").get(id) as any
      return row ? mapIssue(row) : null
    },
    getByIdentifier(identifier: string): Issue | null {
      const row = db.prepare("SELECT * FROM issues WHERE identifier = ?").get(identifier) as any
      return row ? mapIssue(row) : null
    },
    resolve(idOrIdentifier: string): Issue | null {
      return repo.get(idOrIdentifier) ?? repo.getByIdentifier(idOrIdentifier)
    },
    create(input: IssueCreate): Issue {
      const id = randomId("iss")
      const ts = now()
      const status = input.status ?? "backlog"
      const identifier = nextIdentifier(db, input.companyId)
      const assignees = dedupe(input.assigneeIds ?? [])
      const base = applyLifecycle(
        null,
        {
          id,
          companyId: input.companyId,
          identifier,
          title: input.title,
          description: input.description ?? "",
          status,
          priority: input.priority ?? "medium",
          rank: nextRank(db, input.companyId, status),
          assigneeIds: assignees,
          projectId: input.projectId ?? null,
          parentId: input.parentId ?? null,
          labels: input.labels ?? [],
          estimate: normalizeEstimate(input.estimate),
          dueDate: input.dueDate ?? null,
          startedAt: null,
          completedAt: null,
          cancelledAt: null,
          archivedAt: null,
          createdAt: ts,
          updatedAt: ts,
        },
        ts
      )
      db.prepare(
        `INSERT INTO issues (id, company_id, identifier, title, description, status, priority,
          rank, assignee_ids_json, project_id, parent_id, labels_json, estimate, due_date,
          started_at, completed_at, cancelled_at, archived_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        base.id,
        base.companyId,
        base.identifier,
        base.title,
        base.description,
        base.status,
        base.priority,
        base.rank,
        JSON.stringify(base.assigneeIds),
        base.projectId,
        base.parentId,
        JSON.stringify(base.labels),
        base.estimate,
        base.dueDate,
        base.startedAt,
        base.completedAt,
        base.cancelledAt,
        base.archivedAt,
        base.createdAt,
        base.updatedAt
      )
      return repo.get(id)!
    },
    update(id: string, patch: IssueUpdate): Issue | null {
      const current = repo.get(id)
      if (!current) return null
      const ts = now()
      const merged = applyLifecycle(
        current,
        {
          ...current,
          ...patch,
          assigneeIds:
            patch.assigneeIds !== undefined ? dedupe(patch.assigneeIds) : current.assigneeIds,
          labels: patch.labels !== undefined ? dedupe(patch.labels) : current.labels,
          estimate:
            patch.estimate !== undefined ? normalizeEstimate(patch.estimate) : current.estimate,
          dueDate: patch.dueDate !== undefined ? patch.dueDate : current.dueDate,
          archivedAt: patch.archivedAt !== undefined ? patch.archivedAt : current.archivedAt,
        },
        ts
      )
      db.prepare(
        `UPDATE issues
         SET title = ?, description = ?, status = ?, priority = ?, rank = ?, assignee_ids_json = ?,
             project_id = ?, parent_id = ?, labels_json = ?, estimate = ?, due_date = ?,
             started_at = ?, completed_at = ?, cancelled_at = ?, archived_at = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        merged.title,
        merged.description,
        merged.status,
        merged.priority,
        merged.rank,
        JSON.stringify(merged.assigneeIds),
        merged.projectId,
        merged.parentId,
        JSON.stringify(merged.labels),
        merged.estimate,
        merged.dueDate,
        merged.startedAt,
        merged.completedAt,
        merged.cancelledAt,
        merged.archivedAt,
        ts,
        id
      )
      return repo.get(id)
    },
    reorder(status: IssueStatus, orderedIssueIds: ReadonlyArray<string>): Issue[] {
      const ids = dedupe(orderedIssueIds)
      const run = db.transaction(() => {
        ids.forEach((id, index) => {
          repo.update(id, { status, rank: (index + 1) * 1000 })
        })
      })
      run()
      return ids.map((id) => repo.get(id)).filter((i): i is Issue => Boolean(i))
    },
    bulkUpdate(issueIds: ReadonlyArray<string>, input: IssueBulkUpdate): Issue[] {
      const ids = dedupe(issueIds)
      const archivedAt =
        input.archive === undefined ? undefined : input.archive ? now() : null
      const addAssignees = input.addAssigneeIds ?? []
      const removeAssignees = new Set(input.removeAssigneeIds ?? [])
      const addLabels = input.addLabels ?? []
      const removeLabels = new Set(input.removeLabels ?? [])
      const updated: Issue[] = []
      const run = db.transaction(() => {
        for (const id of ids) {
          const current = repo.resolve(id)
          if (!current) continue
          const patch: IssueUpdate = { ...(input.patch ?? {}) }
          if (addAssignees.length || removeAssignees.size) {
            patch.assigneeIds = dedupe([
              ...current.assigneeIds.filter((a) => !removeAssignees.has(a)),
              ...addAssignees,
            ])
          }
          if (addLabels.length || removeLabels.size) {
            patch.labels = dedupe([
              ...current.labels.filter((l) => !removeLabels.has(l)),
              ...addLabels,
            ])
          }
          if (archivedAt !== undefined) patch.archivedAt = archivedAt
          const next = repo.update(current.id, patch)
          if (next) updated.push(next)
        }
      })
      run()
      return updated
    },
    duplicate(id: string, title?: string): Issue | null {
      const current = repo.resolve(id)
      if (!current) return null
      return repo.create({
        companyId: current.companyId,
        title: title ?? `${current.title} copy`,
        description: current.description,
        status: current.status,
        priority: current.priority,
        assigneeIds: [...current.assigneeIds],
        projectId: current.projectId,
        parentId: current.parentId,
        labels: [...current.labels],
        estimate: current.estimate,
        dueDate: current.dueDate,
      })
    },
    delete(id: string): boolean {
      const result = db.prepare("DELETE FROM issues WHERE id = ?").run(id)
      return result.changes > 0
    },
    addAssignee(id: string, assigneeId: string): Issue | null {
      const current = repo.get(id)
      if (!current) return null
      if (current.assigneeIds.includes(assigneeId)) return null
      return repo.update(id, { assigneeIds: [...current.assigneeIds, assigneeId] })
    },
    listLabels(companyId: string): string[] {
      const rows = db
        .prepare("SELECT labels_json FROM issues WHERE company_id = ?")
        .all(companyId) as any[]
      const set = new Set<string>()
      for (const row of rows) {
        try {
          const arr = JSON.parse(row.labels_json) as string[]
          for (const l of arr) set.add(l)
        } catch {}
      }
      return Array.from(set).sort()
    },
    isTerminal(issue: Issue): boolean {
      return TERMINAL_STATUSES.has(issue.status)
    },
  }
  return repo
}
