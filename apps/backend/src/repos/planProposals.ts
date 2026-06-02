import type { DB } from "../db/schema.js"
import { mapPlanProposal } from "../db/mappers.js"
import { now, randomId } from "../lib/ids.js"
import type { PlanEdge, PlanNode, PlanProposal, PlanProposalStatus } from "@gothenburg/protocol"

export type PlanProposalCreate = {
  companyId: string
  rootIssueId: string
  proposedByAgentId?: string | null
  nodes: ReadonlyArray<PlanNode>
  edges: ReadonlyArray<PlanEdge>
  requiredFromUser?: ReadonlyArray<string>
  deliverables?: ReadonlyArray<string>
  rationale?: string | null
}

export type PlanProposalListOptions = {
  status?: PlanProposalStatus
  rootIssueId?: string
}

export const planProposalRepo = (db: DB) => ({
  list(companyId: string, options: PlanProposalListOptions = {}): PlanProposal[] {
    const where: string[] = ["company_id = ?"]
    const params: unknown[] = [companyId]
    if (options.status) {
      where.push("status = ?")
      params.push(options.status)
    }
    if (options.rootIssueId) {
      where.push("root_issue_id = ?")
      params.push(options.rootIssueId)
    }
    const sql = `SELECT * FROM plan_proposals WHERE ${where.join(" AND ")} ORDER BY created_at DESC`
    return (db.prepare(sql).all(...params) as any[]).map(mapPlanProposal)
  },
  get(id: string): PlanProposal | null {
    const row = db.prepare("SELECT * FROM plan_proposals WHERE id = ?").get(id) as any
    return row ? mapPlanProposal(row) : null
  },
  create(input: PlanProposalCreate): PlanProposal {
    const id = randomId("pp")
    db.prepare(
      `INSERT INTO plan_proposals (id, company_id, root_issue_id, proposed_by_agent_id,
        nodes_json, edges_json, required_from_user_json, deliverables_json, rationale, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
    ).run(
      id,
      input.companyId,
      input.rootIssueId,
      input.proposedByAgentId ?? null,
      JSON.stringify(input.nodes),
      JSON.stringify(input.edges),
      JSON.stringify(input.requiredFromUser ?? []),
      JSON.stringify(input.deliverables ?? []),
      input.rationale ?? null,
      now()
    )
    return this.get(id)!
  },
  setStatus(
    id: string,
    status: PlanProposalStatus,
    decidedBy: string,
    rejectionNote?: string | null
  ): PlanProposal | null {
    db.prepare(
      `UPDATE plan_proposals SET status = ?, decided_at = ?, decided_by = ?, rejection_note = ? WHERE id = ?`
    ).run(status, now(), decidedBy, rejectionNote ?? null, id)
    return this.get(id)
  },
})
