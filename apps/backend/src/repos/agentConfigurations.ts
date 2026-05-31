import type { DB } from "../db/schema.js"
import { mapAgentConfiguration } from "../db/mappers.js"
import { now, randomId } from "../lib/ids.js"
import type { AgentConfiguration } from "@gothenburg/protocol"

export type AgentConfigurationCreate = {
  companyId: string
  name: string
  registryAgentId: string
  registryVersion: string
  distribution: AgentConfiguration["distribution"]
  authMethodId?: string | null
  envOverrides?: Record<string, string>
  argsOverrides?: string[]
}

export type AgentConfigurationUpdate = Partial<
  Pick<
    AgentConfiguration,
    "name" | "registryVersion" | "distribution" | "authMethodId" | "envOverrides" | "argsOverrides"
  >
>

export const agentConfigurationRepo = (db: DB) => ({
  list(companyId: string): AgentConfiguration[] {
    return (
      db
        .prepare("SELECT * FROM agent_configurations WHERE company_id = ? ORDER BY created_at DESC")
        .all(companyId) as any[]
    ).map(mapAgentConfiguration)
  },
  get(id: string): AgentConfiguration | null {
    const row = db.prepare("SELECT * FROM agent_configurations WHERE id = ?").get(id) as any
    return row ? mapAgentConfiguration(row) : null
  },
  create(input: AgentConfigurationCreate): AgentConfiguration {
    const id = randomId("ac")
    const ts = now()
    db.prepare(
      `INSERT INTO agent_configurations (id, company_id, name, registry_agent_id, registry_version,
        distribution_json, auth_method_id, env_overrides_json, args_overrides_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      input.companyId,
      input.name,
      input.registryAgentId,
      input.registryVersion,
      JSON.stringify(input.distribution),
      input.authMethodId ?? null,
      JSON.stringify(input.envOverrides ?? {}),
      JSON.stringify(input.argsOverrides ?? []),
      ts,
      ts
    )
    return this.get(id)!
  },
  update(id: string, patch: AgentConfigurationUpdate): AgentConfiguration | null {
    const current = this.get(id)
    if (!current) return null
    const next = { ...current, ...patch }
    db.prepare(
      `UPDATE agent_configurations
       SET name = ?, registry_version = ?, distribution_json = ?, auth_method_id = ?,
           env_overrides_json = ?, args_overrides_json = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      next.name,
      next.registryVersion,
      JSON.stringify(next.distribution),
      next.authMethodId,
      JSON.stringify(next.envOverrides),
      JSON.stringify(next.argsOverrides),
      now(),
      id
    )
    return this.get(id)
  },
  delete(id: string): boolean {
    const info = db.prepare("DELETE FROM agent_configurations WHERE id = ?").run(id)
    return info.changes > 0
  },
})
