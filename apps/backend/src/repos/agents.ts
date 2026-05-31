import type { DB } from "../db/schema.js"
import { mapAgent } from "../db/mappers.js"
import { now, randomId } from "../lib/ids.js"
import type { Agent, AgentStatus } from "@gothenburg/protocol"

export type AgentCreate = {
  companyId: string
  name: string
  role: string
  rolePrompt?: string
  agentConfigurationId?: string | null
  avatarLetter?: string
  reportsTo?: string | null
}

export type AgentUpdate = Partial<{
  name: string
  role: string
  rolePrompt: string
  agentConfigurationId: string | null
  avatarLetter: string
  reportsTo: string | null
  status: AgentStatus
}>

const directReportsFor = (db: DB, agentId: string): string[] => {
  return (db.prepare("SELECT id FROM agents WHERE reports_to = ?").all(agentId) as any[]).map(
    (r) => r.id
  )
}

export const agentRepo = (db: DB) => ({
  list(companyId: string): Agent[] {
    const rows = db
      .prepare("SELECT * FROM agents WHERE company_id = ? ORDER BY created_at")
      .all(companyId) as any[]
    return rows.map((row) => mapAgent(row, directReportsFor(db, row.id)))
  },
  get(id: string): Agent | null {
    const row = db.prepare("SELECT * FROM agents WHERE id = ?").get(id) as any
    if (!row) return null
    return mapAgent(row, directReportsFor(db, id))
  },
  create(input: AgentCreate): Agent {
    const id = randomId("agent")
    const ts = now()
    const avatar = (input.avatarLetter ?? input.name.slice(0, 2)).toUpperCase()
    db.prepare(
      `INSERT INTO agents (id, company_id, name, role, role_prompt, agent_configuration_id,
        status, avatar_letter, reports_to, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'idle', ?, ?, ?, ?)`
    ).run(
      id,
      input.companyId,
      input.name,
      input.role,
      input.rolePrompt ?? "",
      input.agentConfigurationId ?? null,
      avatar,
      input.reportsTo ?? null,
      ts,
      ts
    )
    return this.get(id)!
  },
  update(id: string, patch: AgentUpdate): Agent | null {
    const current = this.get(id)
    if (!current) return null
    const next = { ...current, ...patch }
    db.prepare(
      `UPDATE agents
       SET name = ?, role = ?, role_prompt = ?, agent_configuration_id = ?,
           avatar_letter = ?, reports_to = ?, status = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      next.name,
      next.role,
      next.rolePrompt,
      next.agentConfigurationId,
      next.avatarLetter,
      next.reportsTo,
      next.status,
      now(),
      id
    )
    return this.get(id)
  },
  setStatus(id: string, status: AgentStatus): Agent | null {
    db.prepare("UPDATE agents SET status = ?, updated_at = ? WHERE id = ?").run(status, now(), id)
    return this.get(id)
  },
  delete(id: string): boolean {
    const info = db.prepare("DELETE FROM agents WHERE id = ?").run(id)
    return info.changes > 0
  },
})
