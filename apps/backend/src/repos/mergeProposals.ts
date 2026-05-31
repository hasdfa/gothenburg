import type { DB } from "../db/schema.js"
import { mapMergeProposal } from "../db/mappers.js"
import { now, randomId } from "../lib/ids.js"
import type { MergeProposal, MergeProposalStatus } from "@gothenburg/protocol"

export type MergeProposalCreate = {
  companyId: string
  rootIssueId: string
  proposedByAgentId?: string | null
  summary: string
  childIssueIds: ReadonlyArray<string>
}

export type MergeProposalListOptions = {
  status?: MergeProposalStatus
  rootIssueId?: string
}

export const mergeProposalRepo = (db: DB) => ({
  list(companyId: string, options: MergeProposalListOptions = {}): MergeProposal[] {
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
    const sql = `SELECT * FROM merge_proposals WHERE ${where.join(" AND ")} ORDER BY created_at DESC`
    return (db.prepare(sql).all(...params) as any[]).map(mapMergeProposal)
  },
  get(id: string): MergeProposal | null {
    const row = db.prepare("SELECT * FROM merge_proposals WHERE id = ?").get(id) as any
    return row ? mapMergeProposal(row) : null
  },
  /** A still-pending proposal for this root, if any (used to avoid duplicates). */
  pendingForRoot(rootIssueId: string): MergeProposal | null {
    const row = db
      .prepare("SELECT * FROM merge_proposals WHERE root_issue_id = ? AND status = 'pending' LIMIT 1")
      .get(rootIssueId) as any
    return row ? mapMergeProposal(row) : null
  },
  create(input: MergeProposalCreate): MergeProposal {
    const id = randomId("mp")
    db.prepare(
      `INSERT INTO merge_proposals (id, company_id, root_issue_id, proposed_by_agent_id,
        summary, child_issue_ids_json, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`
    ).run(
      id,
      input.companyId,
      input.rootIssueId,
      input.proposedByAgentId ?? null,
      input.summary,
      JSON.stringify(input.childIssueIds),
      now()
    )
    return this.get(id)!
  },
  setStatus(
    id: string,
    status: MergeProposalStatus,
    decidedBy: string,
    rejectionNote?: string | null
  ): MergeProposal | null {
    db.prepare(
      `UPDATE merge_proposals SET status = ?, decided_at = ?, decided_by = ?, rejection_note = ? WHERE id = ?`
    ).run(status, now(), decidedBy, rejectionNote ?? null, id)
    return this.get(id)
  },
})
