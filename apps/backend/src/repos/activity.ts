import type { DB } from "../db/schema.js"
import { mapActivity } from "../db/mappers.js"
import { now, randomId } from "../lib/ids.js"
import type { ActivityEntry } from "@gothenburg/protocol"

// `list` still maps DB rows because rows from `SELECT *` use snake_case columns.
// `create` skips the round-trip and constructs the entry from the input.

export type ActivityCreate = {
  companyId: string
  actorId: string
  actorType: "agent" | "human" | "system"
  actorName: string
  action: string
  targetType?: string | null
  targetId?: string | null
  targetName?: string | null
}

export type ActivityListOptions = {
  limit?: number
  targetType?: string
  targetId?: string
}

export const activityRepo = (db: DB) => {
  const insertStmt = db.prepare(
    `INSERT INTO activity_entries (id, company_id, actor_id, actor_type, actor_name,
      action, target_type, target_id, target_name, timestamp)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )

  const buildEntry = (input: ActivityCreate, id: string, timestamp: string): ActivityEntry => ({
    id,
    companyId: input.companyId,
    actorId: input.actorId,
    actorType: input.actorType,
    actorName: input.actorName,
    action: input.action,
    targetType: input.targetType ?? null,
    targetId: input.targetId ?? null,
    targetName: input.targetName ?? null,
    timestamp,
  })

  const runInsert = (input: ActivityCreate, id: string, timestamp: string) => {
    insertStmt.run(
      id,
      input.companyId,
      input.actorId,
      input.actorType,
      input.actorName,
      input.action,
      input.targetType ?? null,
      input.targetId ?? null,
      input.targetName ?? null,
      timestamp
    )
  }

  const insertMany = db.transaction((inputs: ActivityCreate[]): ActivityEntry[] => {
    const ts = now()
    return inputs.map((input) => {
      const id = randomId("act")
      runInsert(input, id, ts)
      return buildEntry(input, id, ts)
    })
  })

  return {
  list(companyId: string, options: ActivityListOptions = {}): ActivityEntry[] {
    const where: string[] = ["company_id = ?"]
    const params: unknown[] = [companyId]
    if (options.targetType) {
      where.push("target_type = ?")
      params.push(options.targetType)
    }
    if (options.targetId) {
      where.push("target_id = ?")
      params.push(options.targetId)
    }
    const limit = Math.max(1, Math.min(500, options.limit ?? 50))
    const sql = `SELECT * FROM activity_entries WHERE ${where.join(" AND ")} ORDER BY timestamp DESC LIMIT ?`
    return (db.prepare(sql).all(...params, limit) as any[]).map(mapActivity)
  },
  /** Insert many activity entries in a single transaction. Used for issue-mutation diffs. */
  createMany(inputs: ActivityCreate[]): ActivityEntry[] {
    if (inputs.length === 0) return []
    return insertMany(inputs)
  },
  create(input: ActivityCreate): ActivityEntry {
    const id = randomId("act")
    const timestamp = now()
    runInsert(input, id, timestamp)
    return buildEntry(input, id, timestamp)
  },
  }
}
