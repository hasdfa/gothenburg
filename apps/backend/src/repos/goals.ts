import type { DB } from "../db/schema.js"
import { mapGoal } from "../db/mappers.js"
import { now, randomId } from "../lib/ids.js"
import type { Goal, GoalScope, GoalStatus } from "@gothenburg/protocol"

export type GoalCreate = {
  companyId: string
  title: string
  description?: string | null
  scope?: GoalScope
  status?: GoalStatus
  ownerId?: string | null
}

export const goalRepo = (db: DB) => ({
  list(companyId: string): Goal[] {
    return (
      db.prepare("SELECT * FROM goals WHERE company_id = ? ORDER BY created_at").all(companyId) as any[]
    ).map(mapGoal)
  },
  get(id: string): Goal | null {
    const row = db.prepare("SELECT * FROM goals WHERE id = ?").get(id) as any
    return row ? mapGoal(row) : null
  },
  create(input: GoalCreate): Goal {
    const id = randomId("goal")
    db.prepare(
      `INSERT INTO goals (id, company_id, title, description, scope, status, owner_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      input.companyId,
      input.title,
      input.description ?? null,
      input.scope ?? "company",
      input.status ?? "active",
      input.ownerId ?? null,
      now()
    )
    return this.get(id)!
  },
})
