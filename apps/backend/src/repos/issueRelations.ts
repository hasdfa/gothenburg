import type { DB } from "../db/schema.js"
import { mapIssue, mapIssueRelation } from "../db/mappers.js"
import { now, randomId } from "../lib/ids.js"
import type {
  IssueRelation,
  IssueRelationType,
  IssueResolvedRelation,
  IssueStoredRelationType,
} from "@gothenburg/protocol"

const normalizeRelation = (
  sourceIssueId: string,
  targetIssueId: string,
  type: IssueRelationType
): { sourceIssueId: string; targetIssueId: string; type: IssueStoredRelationType } => {
  if (type === "blocked_by") {
    return { sourceIssueId: targetIssueId, targetIssueId: sourceIssueId, type: "blocks" }
  }
  if (type === "related" || type === "duplicates") {
    return sourceIssueId < targetIssueId
      ? { sourceIssueId, targetIssueId, type }
      : { sourceIssueId: targetIssueId, targetIssueId: sourceIssueId, type }
  }
  return { sourceIssueId, targetIssueId, type }
}

export const issueRelationRepo = (db: DB) => ({
  listRaw(issueId: string): IssueRelation[] {
    return (
      db
        .prepare(
          `SELECT * FROM issue_relations
           WHERE source_issue_id = ? OR target_issue_id = ?
           ORDER BY created_at DESC`
        )
        .all(issueId, issueId) as any[]
    ).map(mapIssueRelation)
  },
  listForCompany(companyId: string): IssueRelation[] {
    return (
      db
        .prepare("SELECT * FROM issue_relations WHERE company_id = ? ORDER BY created_at")
        .all(companyId) as any[]
    ).map(mapIssueRelation)
  },
  listResolved(issueId: string): IssueResolvedRelation[] {
    const rows = db
      .prepare(
        `SELECT
           ir.id AS relation_id,
           ir.source_issue_id AS relation_source_issue_id,
           ir.target_issue_id AS relation_target_issue_id,
           ir.type AS relation_type,
           ir.created_at AS relation_created_at,
           other.*
         FROM issue_relations ir
         JOIN issues other
           ON other.id = CASE
             WHEN ir.source_issue_id = ? THEN ir.target_issue_id
             ELSE ir.source_issue_id
           END
         WHERE ir.source_issue_id = ? OR ir.target_issue_id = ?
         ORDER BY ir.created_at DESC`
      )
      .all(issueId, issueId, issueId) as any[]

    return rows.map((row) => {
      const relation: IssueRelation = {
        id: row.relation_id,
        companyId: row.company_id,
        sourceIssueId: row.relation_source_issue_id,
        targetIssueId: row.relation_target_issue_id,
        type: row.relation_type,
        createdAt: row.relation_created_at,
      }
      const publicType: IssueRelationType =
        relation.type === "blocks" && relation.targetIssueId === issueId
          ? "blocked_by"
          : relation.type
      return {
        id: relation.id,
        type: publicType,
        issue: mapIssue(row),
        createdAt: relation.createdAt,
      }
    })
  },
  create(
    companyId: string,
    sourceIssueId: string,
    targetIssueId: string,
    type: IssueRelationType
  ): { ok: true; relation: IssueRelation } | { ok: false; code: string; message: string } {
    if (sourceIssueId === targetIssueId) {
      return { ok: false, code: "validation_failed", message: "issue cannot relate to itself" }
    }
    const normalized = normalizeRelation(sourceIssueId, targetIssueId, type)
    const id = randomId("rel")
    const ts = now()
    db.prepare(
      `INSERT OR IGNORE INTO issue_relations
        (id, company_id, source_issue_id, target_issue_id, type, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, companyId, normalized.sourceIssueId, normalized.targetIssueId, normalized.type, ts)

    const row = db
      .prepare(
        `SELECT * FROM issue_relations
         WHERE source_issue_id = ? AND target_issue_id = ? AND type = ?`
      )
      .get(normalized.sourceIssueId, normalized.targetIssueId, normalized.type) as any
    return { ok: true, relation: mapIssueRelation(row) }
  },
  deleteForIssue(issueId: string, relationId: string): boolean {
    const result = db
      .prepare(
        `DELETE FROM issue_relations
         WHERE id = ? AND (source_issue_id = ? OR target_issue_id = ?)`
      )
      .run(relationId, issueId, issueId)
    return result.changes > 0
  },
})
