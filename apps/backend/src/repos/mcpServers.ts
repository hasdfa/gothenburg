import type { DB } from "../db/schema.js"
import { mapMcpServer } from "../db/mappers.js"
import { now, randomId } from "../lib/ids.js"
import type { McpServerRef } from "@gothenburg/protocol"

export type McpServerCreate = {
  agentId: string
  name: string
  command: string
  args?: string[]
  env?: Record<string, string>
}

export const mcpServerRepo = (db: DB) => ({
  list(agentId: string): McpServerRef[] {
    return (
      db.prepare("SELECT * FROM mcp_servers WHERE agent_id = ? ORDER BY created_at").all(agentId) as any[]
    ).map(mapMcpServer)
  },
  create(input: McpServerCreate): McpServerRef {
    const id = randomId("mcp")
    const ts = now()
    db.prepare(
      `INSERT INTO mcp_servers (id, agent_id, name, command, args_json, env_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      input.agentId,
      input.name,
      input.command,
      JSON.stringify(input.args ?? []),
      JSON.stringify(input.env ?? {}),
      ts
    )
    const row = db.prepare("SELECT * FROM mcp_servers WHERE id = ?").get(id) as any
    return mapMcpServer(row)
  },
  delete(id: string): boolean {
    const info = db.prepare("DELETE FROM mcp_servers WHERE id = ?").run(id)
    return info.changes > 0
  },
})
