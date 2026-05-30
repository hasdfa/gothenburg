/**
 * Viking knowledge-bridge MCP server (Milestone 2).
 *
 * Spawned per-run by the parent backend (see AcpClientPool) alongside the
 * platform MCP, and given the project scope via env. Talks stdio JSON-RPC with
 * the ACP agent on one side, and HTTP with a self-hosted OpenViking instance
 * (https://openviking.ai) on the other — the agents' shared, per-project memory.
 *
 * Tools:
 *   kb_write  — write/append a note at a project-scoped path
 *   kb_read   — read a note back by path
 *   kb_search — semantic find across the project's knowledge (grep fallback)
 *
 * Every path is pinned under VIKING_PROJECT_PREFIX (e.g.
 * `viking://resources/<companySlug>/`), so an agent can only read/write its own
 * project's memory — tenant isolation by construction.
 *
 * OpenViking REST contract (from crates/ov_cli/src/client.rs):
 *   POST /api/v1/content/write   { uri, content, mode, wait }
 *   GET  /api/v1/content/read?uri=...
 *   POST /api/v1/search/find     { query, target_uri, limit }
 *   POST /api/v1/search/grep     { uri, pattern, ignore_case, node_limit, level_limit }
 * Auth: X-API-Key header.
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js"

const BASE_URL = (process.env.VIKING_BASE_URL ?? "http://localhost:1933").replace(/\/$/, "")
const API_KEY = process.env.VIKING_API_KEY ?? ""
// Project scope prefix, always ending in "/". Everything this agent touches
// lives under it.
const RAW_PREFIX = process.env.VIKING_PROJECT_PREFIX ?? "viking://resources/default/"
const PREFIX = RAW_PREFIX.endsWith("/") ? RAW_PREFIX : `${RAW_PREFIX}/`
// OpenViking multi-tenancy: data APIs require account + user identity headers
// alongside the API key. We scope per company at the path level; account/user
// default to the root tenant unless overridden.
const ACCOUNT = process.env.VIKING_ACCOUNT ?? "default"
const USER = process.env.VIKING_USER ?? "default"

/** Resolve a caller-supplied path to a scoped, absolute viking:// uri. */
const scopedUri = (path: string): string => {
  const p = (path ?? "").trim()
  if (!p) return PREFIX.replace(/\/$/, "")
  if (p.startsWith("viking://")) {
    if (p === PREFIX.replace(/\/$/, "") || p.startsWith(PREFIX)) return p
    throw new Error(`path ${p} is outside this project's scope (${PREFIX})`)
  }
  return PREFIX + p.replace(/^\/+/, "")
}

const tools = [
  {
    name: "kb_write",
    description:
      "Save a note to the project's shared knowledge base so teammates (and your future self) can find it. " +
      "`path` is relative to the project (e.g. 'decisions/auth.md'). Use this to record decisions, findings, " +
      "and interfaces other agents will need.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Project-relative path, e.g. 'findings/api-base-url.md'." },
        content: { type: "string" },
        mode: { type: "string", enum: ["overwrite", "append"], description: "Default overwrite." },
      },
      required: ["path", "content"],
      additionalProperties: false,
    },
  },
  {
    name: "kb_read",
    description: "Read a note back from the project's shared knowledge base by its path.",
    inputSchema: {
      type: "object",
      properties: { path: { type: "string" } },
      required: ["path"],
      additionalProperties: false,
    },
  },
  {
    name: "kb_search",
    description:
      "Search the project's shared knowledge base for relevant notes. Call this at the start of a task to reuse " +
      "what teammates already learned instead of rederiving it.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        limit: { type: "number", description: "Max results (default 5)." },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
]

const apiCall = async (method: string, path: string, body?: unknown): Promise<unknown> => {
  const headers: Record<string, string> = {
    "X-OpenViking-Account": ACCOUNT,
    "X-OpenViking-User": USER,
  }
  if (API_KEY) headers["X-API-Key"] = API_KEY
  if (body) headers["Content-Type"] = "application/json"
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${text || res.statusText}`)
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

const ok = (payload: unknown) => ({
  content: [{ type: "text" as const, text: typeof payload === "string" ? payload : JSON.stringify(payload, null, 2) }],
})
const fail = (message: string) => ({ isError: true, content: [{ type: "text" as const, text: message }] })

const handleCall = async (name: string, args: Record<string, unknown>) => {
  switch (name) {
    case "kb_write": {
      const uri = scopedUri(String(args.path))
      const content = String(args.content ?? "")
      const write = (mode: string) =>
        apiCall("POST", "/api/v1/content/write", { uri, content, mode, wait: true })
      // OpenViking modes are create (new) | replace (existing) | append. We
      // present a single create-or-replace "write": try create, fall back to
      // replace if the path already exists. `append` is honored directly.
      let result: unknown
      if (args.mode === "append") {
        result = await write("append")
      } else {
        try {
          result = await write("create")
        } catch (err) {
          if (/already.?exists/i.test(err instanceof Error ? err.message : String(err))) {
            result = await write("replace")
          } else {
            throw err
          }
        }
      }
      return ok({ uri, result })
    }
    case "kb_read": {
      const uri = scopedUri(String(args.path))
      const content = await apiCall("GET", `/api/v1/content/read?uri=${encodeURIComponent(uri)}`)
      return ok(content)
    }
    case "kb_search": {
      const limit = typeof args.limit === "number" ? args.limit : 5
      const query = String(args.query ?? "")
      const target = PREFIX.replace(/\/$/, "")
      try {
        const found = await apiCall("POST", "/api/v1/search/find", {
          query,
          target_uri: target,
          limit,
        })
        return ok(found)
      } catch {
        // Semantic find needs an embedding backend; fall back to lexical grep.
        const grepped = await apiCall("POST", "/api/v1/search/grep", {
          uri: target,
          pattern: query,
          ignore_case: true,
          node_limit: limit,
          level_limit: 5,
        })
        return ok(grepped)
      }
    }
    default:
      return fail(`unknown tool: ${name}`)
  }
}

const server = new Server({ name: "viking-kb", version: "0.1.0" }, { capabilities: { tools: {} } })
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }))
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const name = request.params.name
  const args = (request.params.arguments ?? {}) as Record<string, unknown>
  try {
    return await handleCall(name, args)
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err))
  }
})

const transport = new StdioServerTransport()
await server.connect(transport)
