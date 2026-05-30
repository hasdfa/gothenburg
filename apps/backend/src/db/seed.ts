import type { DB } from "./schema.js"
import { now, randomId } from "../lib/ids.js"

/**
 * Pick the oldest company in the DB, if any. Used as a fallback when a request
 * doesn't include an X-Paperclip-Company header — keeps legacy single-company
 * clients working while we transition the dashboard to send the header.
 */
export function getFallbackCompanyId(db: DB): string | null {
  const row = db
    .prepare("SELECT id FROM companies ORDER BY created_at LIMIT 1")
    .get() as { id: string } | undefined
  return row?.id ?? null
}

/**
 * Optional dev seed — only runs when PAPERCLIP_SEED_DEFAULT_COMPANY=true so the
 * boot path doesn't silently auto-create a company. The dashboard's
 * /new-company onboarding is the supported way to create the first company.
 */
export function seedDefaultCompanyIfRequested(db: DB): string | null {
  if (process.env.PAPERCLIP_SEED_DEFAULT_COMPANY !== "true") return null
  const existing = getFallbackCompanyId(db)
  if (existing) return existing

  const companyId = randomId("comp")
  const created = now()
  db.prepare(
    `INSERT INTO companies (id, name, slug, mission, logo_url, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(companyId, "AI Research Labs", "AIR", "Build cutting-edge AI solutions", null, created)
  return companyId
}
