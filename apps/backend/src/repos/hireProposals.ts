import type { DB } from "../db/schema.js"
import { mapHireProposal } from "../db/mappers.js"
import { now, randomId } from "../lib/ids.js"
import type { HireProposal, HireProposalStatus } from "@gothenburg/protocol"

export type HireProposalCreate = {
  companyId: string
  proposedByAgentId: string | null
  name: string
  role: string
  rolePrompt?: string
  agentConfigurationId?: string | null
  reportsTo?: string | null
  rationale?: string | null
}

export type HireProposalListOptions = {
  status?: HireProposalStatus
}

export const hireProposalRepo = (db: DB) => ({
  list(companyId: string, options: HireProposalListOptions = {}): HireProposal[] {
    const where: string[] = ["company_id = ?"]
    const params: unknown[] = [companyId]
    if (options.status) {
      where.push("status = ?")
      params.push(options.status)
    }
    const sql = `SELECT * FROM hire_proposals WHERE ${where.join(" AND ")} ORDER BY created_at DESC`
    return (db.prepare(sql).all(...params) as any[]).map(mapHireProposal)
  },
  get(id: string): HireProposal | null {
    const row = db.prepare("SELECT * FROM hire_proposals WHERE id = ?").get(id) as any
    return row ? mapHireProposal(row) : null
  },
  create(input: HireProposalCreate): HireProposal {
    const id = randomId("hp")
    db.prepare(
      `INSERT INTO hire_proposals (id, company_id, proposed_by_agent_id, name, role, role_prompt,
        agent_configuration_id, reports_to, rationale, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
    ).run(
      id,
      input.companyId,
      input.proposedByAgentId,
      input.name,
      input.role,
      input.rolePrompt ?? "",
      input.agentConfigurationId ?? null,
      input.reportsTo ?? null,
      input.rationale ?? null,
      now()
    )
    return this.get(id)!
  },
  setStatus(id: string, status: HireProposalStatus, decidedBy: string): HireProposal | null {
    db.prepare(
      `UPDATE hire_proposals SET status = ?, decided_at = ?, decided_by = ? WHERE id = ?`
    ).run(status, now(), decidedBy, id)
    return this.get(id)
  },
})
