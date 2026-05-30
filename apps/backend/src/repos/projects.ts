import type { DB } from "../db/schema.js"
import { mapProject } from "../db/mappers.js"
import { now, randomId } from "../lib/ids.js"
import type { Project } from "@gothenburg/protocol"

export type ProjectCreate = {
  companyId: string
  name: string
  slug: string
}

export const projectRepo = (db: DB) => ({
  list(companyId: string): Project[] {
    return (
      db.prepare("SELECT * FROM projects WHERE company_id = ? ORDER BY created_at").all(companyId) as any[]
    ).map(mapProject)
  },
  get(id: string): Project | null {
    const row = db.prepare("SELECT * FROM projects WHERE id = ?").get(id) as any
    return row ? mapProject(row) : null
  },
  getBySlug(companyId: string, slug: string): Project | null {
    const row = db
      .prepare("SELECT * FROM projects WHERE company_id = ? AND slug = ?")
      .get(companyId, slug) as any
    return row ? mapProject(row) : null
  },
  create(input: ProjectCreate): Project {
    const id = randomId("proj")
    db.prepare(
      `INSERT INTO projects (id, company_id, name, slug, created_at) VALUES (?, ?, ?, ?, ?)`
    ).run(id, input.companyId, input.name, input.slug, now())
    return this.get(id)!
  },
})
