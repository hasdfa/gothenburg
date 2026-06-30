import type { DB } from "../db/schema.js"
import { now } from "../lib/ids.js"
import { decryptSecret, encryptSecret } from "../lib/secrets-crypto.js"

/** Public metadata about a stored secret — never the value. */
export type SecretMeta = { key: string; kind: string; note: string | null; createdAt: string; updatedAt: string }

export const secretsRepo = (db: DB) => ({
  /** Store/replace a secret value (encrypted at rest). */
  set(companyId: string, key: string, value: string, kind = "secret", note: string | null = null): SecretMeta {
    const ts = now()
    db.prepare(
      `INSERT INTO company_secrets (company_id, key, value_enc, kind, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(company_id, key) DO UPDATE SET value_enc = excluded.value_enc, kind = excluded.kind,
         note = excluded.note, updated_at = excluded.updated_at`
    ).run(companyId, key, encryptSecret(value), kind, note, ts, ts)
    return this.meta(companyId, key)!
  },
  /** Decrypt a secret value — SERVER-SIDE ONLY (never return to an LLM/UI). */
  get(companyId: string, key: string): string | null {
    const row = db
      .prepare("SELECT value_enc FROM company_secrets WHERE company_id = ? AND key = ?")
      .get(companyId, key) as { value_enc?: string } | undefined
    if (!row?.value_enc) return null
    try {
      return decryptSecret(row.value_enc)
    } catch {
      return null
    }
  },
  meta(companyId: string, key: string): SecretMeta | null {
    const row = db
      .prepare("SELECT key, kind, note, created_at, updated_at FROM company_secrets WHERE company_id = ? AND key = ?")
      .get(companyId, key) as any
    return row ? { key: row.key, kind: row.kind, note: row.note, createdAt: row.created_at, updatedAt: row.updated_at } : null
  },
  /** List secret metadata (keys/kinds) for a company — NO values. */
  listKeys(companyId: string): SecretMeta[] {
    return (
      db
        .prepare("SELECT key, kind, note, created_at, updated_at FROM company_secrets WHERE company_id = ? ORDER BY created_at")
        .all(companyId) as any[]
    ).map((r) => ({ key: r.key, kind: r.kind, note: r.note, createdAt: r.created_at, updatedAt: r.updated_at }))
  },
  has(companyId: string, key: string): boolean {
    return !!db.prepare("SELECT 1 FROM company_secrets WHERE company_id = ? AND key = ?").get(companyId, key)
  },
})
