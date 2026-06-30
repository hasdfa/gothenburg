/**
 * Platform MCP server.
 *
 * Spawned per-run by the parent backend (see AcpClientPool.bridgeJsonRpc) and
 * given the agent/issue identity via env. Talks stdio JSON-RPC with the ACP
 * agent on one side, and HTTP with the parent backend on the other.
 *
 * Tools:
 *   list_team           — names + roles of every agent in the company
 *   read_issue          — title/description/recent messages for any issue
 *   create_subissue     — child issue with optional assignees; auto-runs them
 *   add_comment         — post a chat message; optionally route to a target agent
 *   update_issue_status — explicit status transition (todo|in_progress|in_review)
 *   propose_hire        — register a pending HireProposal awaiting human approval
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js"
import { PAPERCLIP_COMPANY_HEADER } from "@gothenburg/protocol"

const API_BASE = process.env.PAPERCLIP_API_BASE ?? "http://localhost:3001/api"
const AGENT_ID = process.env.PAPERCLIP_AGENT_ID ?? ""
const ISSUE_ID = process.env.PAPERCLIP_ISSUE_ID ?? ""
const COMPANY_ID = process.env.PAPERCLIP_COMPANY_ID ?? ""

if (!AGENT_ID) {
  process.stderr.write("[paperclip-mcp] missing PAPERCLIP_AGENT_ID\n")
  process.exit(1)
}
if (!COMPANY_ID) {
  process.stderr.write("[paperclip-mcp] missing PAPERCLIP_COMPANY_ID\n")
  process.exit(1)
}

const tools = [
  {
    name: "list_team",
    description:
      "List every employee in your company with their role, status, and reporting structure.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "read_issue",
    description:
      "Read another issue's current state and recent messages. Use to inspect work you've delegated or follow up on related items.",
    inputSchema: {
      type: "object",
      properties: {
        issueId: {
          type: "string",
          description: "Issue id (e.g. 'iss_abc123') or identifier (e.g. 'AIR-2').",
        },
      },
      required: ["issueId"],
      additionalProperties: false,
    },
  },
  {
    name: "create_subissue",
    description:
      "Create a child issue under your current issue. If you set assigneeIds to agent ids, those agents " +
      "auto-run on it (delegate work). Set assigneeIds to ['human-board'] to assign a task to the HUMAN " +
      "— use this whenever you need something from them (a credential, asset, decision, or approval): " +
      "describe exactly what to provide in the description. It appears on the board for the human and " +
      "does not auto-run; the human completes it there. " +
      "TO REQUEST A SECRET/CREDENTIAL (API key, token, password): assign to ['human-board'] and add the " +
      "label 'secret:<key>' (e.g. 'secret:shopify_admin_token') — the human gets a secure input that " +
      "stores the value encrypted; NEVER ask for secrets in plain chat. " +
      "FOR REAL-MONEY SPEND (buying a domain, ad budget, inventory): assign to ['human-board'] and add the " +
      "label 'spend' — the human is guided to either pay directly or set up a spending-limited card scoped " +
      "to this company, stored securely. Reference a stored secret in your work by its key; the value is " +
      "injected server-side and never exposed to you.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        description: { type: "string" },
        priority: {
          type: "string",
          enum: ["critical", "high", "medium", "low"],
        },
        assigneeIds: {
          type: "array",
          items: { type: "string" },
          description: "Agent ids of the assignees. Pass an empty array to leave unassigned.",
        },
        labels: {
          type: "array",
          items: { type: "string" },
          description:
            "Optional labels. Use 'secret:<key>' to request an encrypted credential, or 'spend' for real-money spend.",
        },
      },
      required: ["title"],
      additionalProperties: false,
    },
  },
  {
    name: "add_comment",
    description:
      "Post a chat message to any issue. If you set targetAssigneeId to another agent, that agent will be added to the issue (if not already assigned) and immediately triggered to engage with the comment.",
    inputSchema: {
      type: "object",
      properties: {
        issueId: { type: "string", description: "Issue id or identifier (default: current issue)." },
        content: { type: "string" },
        targetAssigneeId: { type: "string", description: "Agent id, or 'human-board' to address Board." },
      },
      required: ["content"],
      additionalProperties: false,
    },
  },
  {
    name: "update_issue_status",
    description:
      "Change the status of an issue. Allowed: todo, in_progress, in_review. Marking 'done' is a human-only action.",
    inputSchema: {
      type: "object",
      properties: {
        issueId: { type: "string" },
        status: { type: "string", enum: ["todo", "in_progress", "in_review"] },
      },
      required: ["status"],
      additionalProperties: false,
    },
  },
  {
    name: "propose_plan",
    description:
      "Decompose your current issue into a plan of sub-tasks for human approval. " +
      "Provide `nodes` (each a sub-task with a title, optional description, and optional " +
      "suggestedAssigneeId from the team snapshot) and `edges` (dependencies: each {fromIndex, toIndex} " +
      "means node fromIndex must finish before node toIndex starts — index into your nodes array). " +
      "Independent nodes (no incoming edge) run in parallel. Do NOT do the work yourself; just propose " +
      "the plan. A human approves it, then the platform creates the sub-issues and runs them.",
    inputSchema: {
      type: "object",
      properties: {
        nodes: {
          type: "array",
          items: {
            type: "object",
            properties: {
              title: { type: "string" },
              description: { type: "string" },
              suggestedAssigneeId: { type: "string", description: "Agent id, or omit to leave unassigned." },
              acceptanceCriteria: { type: "string", description: "How to tell this sub-task is done (checked at the merge gate)." },
            },
            required: ["title"],
            additionalProperties: false,
          },
        },
        edges: {
          type: "array",
          items: {
            type: "object",
            properties: {
              fromIndex: { type: "number" },
              toIndex: { type: "number" },
            },
            required: ["fromIndex", "toIndex"],
            additionalProperties: false,
          },
        },
        requiredFromUser: {
          type: "array",
          items: { type: "string" },
          description: "MINIMAL list of things you need FROM the human to proceed (credentials, decisions, assets). Empty if fully self-sufficient.",
        },
        deliverables: {
          type: "array",
          items: { type: "string" },
          description: "The concrete deliverables the human expects at the end.",
        },
        rationale: { type: "string", description: "Brief note on the decomposition approach." },
      },
      required: ["nodes"],
      additionalProperties: false,
    },
  },
  {
    name: "acquire_file_lock",
    description:
      "Optional. Before writing files that a sibling sub-task might also write, acquire advisory locks on " +
      "those paths so writes are serialized. Returns {ok:true} if granted, or {ok:false, conflicts} if " +
      "another task holds them — in that case wait and retry. Only needed when the orchestrator says two " +
      "parallel sub-tasks share a file; skip it otherwise.",
    inputSchema: {
      type: "object",
      properties: { paths: { type: "array", items: { type: "string" } } },
      required: ["paths"],
      additionalProperties: false,
    },
  },
  {
    name: "release_file_lock",
    description: "Release advisory file locks you acquired with acquire_file_lock once you're done writing.",
    inputSchema: {
      type: "object",
      properties: { paths: { type: "array", items: { type: "string" } } },
      required: ["paths"],
      additionalProperties: false,
    },
  },
  {
    name: "propose_merge",
    description:
      "Once all sub-tasks of your current issue are complete, call this with a concise integration " +
      "`summary` of what was accomplished across them and whether the objective is met. It posts a merge " +
      "proposal for the human to approve (which closes the parent issue). Sub-task list is derived " +
      "automatically — you only provide the summary.",
    inputSchema: {
      type: "object",
      properties: { summary: { type: "string" } },
      required: ["summary"],
      additionalProperties: false,
    },
  },
  {
    name: "submit_verification",
    description:
      "Submit your acceptance-criteria verdict for the sub-task you are reviewing (your current issue). " +
      "Set met=true ONLY if the acceptance criteria are genuinely satisfied; otherwise met=false with a " +
      "one-line `reason` naming what is missing. met=true advances the card to done; met=false sends it " +
      "back to the board as an unmet blocker. Call this exactly once, then stop.",
    inputSchema: {
      type: "object",
      properties: {
        met: { type: "boolean", description: "Whether the acceptance criteria are genuinely met." },
        reason: { type: "string", description: "One-line justification (what is missing, if not met)." },
      },
      required: ["met", "reason"],
      additionalProperties: false,
    },
  },
  {
    name: "propose_hire",
    description:
      "Propose hiring a new employee. Creates a pending proposal; a human reviewer will approve or reject. Reference an existing agentConfigurationId from the team snapshot.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        role: { type: "string" },
        rolePrompt: { type: "string", description: "System prompt for the new agent." },
        agentConfigurationId: { type: "string" },
        reportsTo: { type: "string", description: "Optional manager agent id." },
        rationale: { type: "string", description: "Why this hire matters right now." },
      },
      required: ["name", "role", "agentConfigurationId", "rationale"],
      additionalProperties: false,
    },
  },
]

const apiCall = async (
  method: string,
  path: string,
  body?: unknown
): Promise<unknown> => {
  const headers: Record<string, string> = { [PAPERCLIP_COMPANY_HEADER]: COMPANY_ID }
  if (body) headers["Content-Type"] = "application/json"
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await response.text()
  if (!response.ok) {
    throw new Error(`${method} ${path} → ${response.status}: ${text || response.statusText}`)
  }
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

const ok = (payload: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
})

const fail = (message: string) => ({
  isError: true,
  content: [{ type: "text" as const, text: message }],
})

const handleCall = async (
  name: string,
  args: Record<string, unknown>
): Promise<{ content: Array<{ type: "text"; text: string }>; isError?: boolean }> => {
  switch (name) {
    case "list_team": {
      const agents = await apiCall("GET", "/agents")
      const compact = (Array.isArray(agents) ? agents : []).map((a: any) => ({
        id: a.id,
        name: a.name,
        role: a.role,
        status: a.status,
        reportsTo: a.reportsTo,
        self: a.id === AGENT_ID,
      }))
      return ok(compact)
    }
    case "read_issue": {
      const id = String(args.issueId)
      const issue = await apiCall("GET", `/issues/${encodeURIComponent(id)}`)
      const messages = await apiCall("GET", `/issues/${encodeURIComponent(id)}/messages`)
      return ok({
        issue,
        recentMessages: Array.isArray(messages)
          ? messages.slice(-5).map((m: any) => ({
              author: m.authorId,
              authorType: m.authorType,
              content: m.content?.slice(0, 500) ?? "",
              createdAt: m.createdAt,
            }))
          : [],
      })
    }
    case "create_subissue": {
      const created = await apiCall("POST", "/issues", {
        title: args.title,
        description: args.description ?? "",
        priority: args.priority ?? "medium",
        status: "todo",
        parentId: ISSUE_ID || null,
        assigneeIds: Array.isArray(args.assigneeIds) ? args.assigneeIds : [],
        labels: Array.isArray(args.labels) ? args.labels : [],
      })
      return ok(created)
    }
    case "add_comment": {
      const targetIssue = (args.issueId as string | undefined) ?? ISSUE_ID
      if (!targetIssue) return fail("issueId required (no current issue in context)")
      const created = await apiCall(
        "POST",
        `/issues/${encodeURIComponent(targetIssue)}/messages`,
        {
          authorId: AGENT_ID,
          authorType: "agent",
          content: args.content,
          targetAssigneeId: args.targetAssigneeId ?? null,
        }
      )
      return ok(created)
    }
    case "update_issue_status": {
      const targetIssue = (args.issueId as string | undefined) ?? ISSUE_ID
      if (!targetIssue) return fail("issueId required (no current issue in context)")
      const updated = await apiCall(
        "PATCH",
        `/issues/${encodeURIComponent(targetIssue)}`,
        { status: args.status }
      )
      return ok(updated)
    }
    case "propose_plan": {
      if (!ISSUE_ID) return fail("no current issue in context to decompose")
      const created = await apiCall("POST", "/plan-proposals", {
        rootIssueId: ISSUE_ID,
        proposedByAgentId: AGENT_ID,
        nodes: Array.isArray(args.nodes) ? args.nodes : [],
        edges: Array.isArray(args.edges) ? args.edges : [],
        requiredFromUser: Array.isArray(args.requiredFromUser) ? args.requiredFromUser : [],
        deliverables: Array.isArray(args.deliverables) ? args.deliverables : [],
        rationale: args.rationale ?? null,
      })
      return ok(created)
    }
    case "acquire_file_lock": {
      if (!ISSUE_ID) return fail("no current issue in context")
      return ok(await apiCall("POST", "/locks/acquire", { holder: ISSUE_ID, paths: args.paths ?? [] }))
    }
    case "release_file_lock": {
      if (!ISSUE_ID) return fail("no current issue in context")
      return ok(await apiCall("POST", "/locks/release", { holder: ISSUE_ID, paths: args.paths ?? [] }))
    }
    case "propose_merge": {
      if (!ISSUE_ID) return fail("no current issue in context to merge")
      const created = await apiCall("POST", "/merge-proposals", {
        rootIssueId: ISSUE_ID,
        proposedByAgentId: AGENT_ID,
        summary: args.summary ?? "",
      })
      return ok(created)
    }
    case "submit_verification": {
      if (!ISSUE_ID) return fail("no current issue in context to verify")
      const result = await apiCall("POST", `/issues/${encodeURIComponent(ISSUE_ID)}/verification`, {
        met: args.met === true,
        reason: typeof args.reason === "string" ? args.reason : "",
      })
      return ok(result)
    }
    case "propose_hire": {
      const created = await apiCall("POST", "/hire-proposals", {
        proposedByAgentId: AGENT_ID,
        name: args.name,
        role: args.role,
        rolePrompt: args.rolePrompt ?? "",
        agentConfigurationId: args.agentConfigurationId,
        reportsTo: args.reportsTo ?? null,
        rationale: args.rationale,
      })
      return ok(created)
    }
    default:
      return fail(`unknown tool: ${name}`)
  }
}

const server = new Server(
  { name: "paperclip", version: "0.1.0" },
  { capabilities: { tools: {} } }
)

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
