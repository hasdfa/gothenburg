import type { DB } from "../db/schema.js"
import { mapCompany } from "../db/mappers.js"
import { now, randomId } from "../lib/ids.js"
import type { Company } from "@gothenburg/protocol"

export type CompanyCreate = {
  name: string
  slug?: string | null
  mission?: string | null
  logoUrl?: string | null
}

/**
 * Derive a uppercase 3-6 letter slug from a company name. Used when callers
 * don't provide one. Keeps the URL short and Linear-ish (`/AIR/issues`).
 */
const deriveSlug = (name: string): string => {
  const words = name
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
  if (words.length === 0) return "ORG"
  if (words.length === 1) return words[0].slice(0, 4)
  const initials = words.map((w) => w[0]).join("")
  return initials.length >= 2 ? initials.slice(0, 5) : words[0].slice(0, 4)
}

export const companyRepo = (db: DB) => ({
  list(): Company[] {
    return (db.prepare("SELECT * FROM companies ORDER BY created_at").all() as any[]).map(mapCompany)
  },
  get(id: string): Company | null {
    const row = db.prepare("SELECT * FROM companies WHERE id = ?").get(id) as any
    return row ? mapCompany(row) : null
  },
  getBySlug(slug: string): Company | null {
    const row = db.prepare("SELECT * FROM companies WHERE slug = ?").get(slug) as any
    return row ? mapCompany(row) : null
  },
  getDefault(): Company | null {
    const row = db.prepare("SELECT * FROM companies ORDER BY created_at LIMIT 1").get() as any
    return row ? mapCompany(row) : null
  },
  create(input: CompanyCreate): Company {
    const id = randomId("comp")
    const created = now()
    const slug = (input.slug?.trim() || deriveSlug(input.name)).toUpperCase()
    db.prepare(
      `INSERT INTO companies (id, name, slug, mission, logo_url, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, input.name, slug, input.mission ?? null, input.logoUrl ?? null, created)
    return this.get(id)!
  },
  update(id: string, patch: Partial<Pick<Company, "name" | "slug" | "mission" | "logoUrl">>): Company | null {
    const current = this.get(id)
    if (!current) return null
    const next = { ...current, ...patch }
    db.prepare(
      `UPDATE companies SET name = ?, slug = ?, mission = ?, logo_url = ? WHERE id = ?`
    ).run(next.name, next.slug, next.mission, next.logoUrl, id)
    return this.get(id)
  },
})
