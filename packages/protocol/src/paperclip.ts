import { Schema } from "effect"

// ============ STATUS ENUMS ============

export const IssueStatus = Schema.Literal(
  "backlog",
  "todo",
  "in_progress",
  "in_review",
  "done",
  "cancelled"
)
export type IssueStatus = typeof IssueStatus.Type

export const AgentStatus = Schema.Literal("idle", "running", "paused", "error")
export type AgentStatus = typeof AgentStatus.Type

export const Priority = Schema.Literal("critical", "high", "medium", "low")
export type Priority = typeof Priority.Type

export const GoalStatus = Schema.Literal("active", "completed", "cancelled")
export type GoalStatus = typeof GoalStatus.Type

export const GoalScope = Schema.Literal("company", "team", "project")
export type GoalScope = typeof GoalScope.Type

export const RunStatus = Schema.Literal("running", "completed", "failed", "cancelled")
export type RunStatus = typeof RunStatus.Type

export const RunStopReason = Schema.Literal(
  "end_turn",
  "max_tokens",
  "max_turn_requests",
  "refusal",
  "cancelled"
)
export type RunStopReason = typeof RunStopReason.Type

// ============ COMPANY ============

export const Company = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  slug: Schema.String,
  mission: Schema.NullOr(Schema.String),
  logoUrl: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
})
export type Company = typeof Company.Type

// ============ ACP DISTRIBUTION ============

export const AcpPlatform = Schema.Literal(
  "darwin-aarch64",
  "darwin-x86_64",
  "linux-aarch64",
  "linux-x86_64",
  "windows-aarch64",
  "windows-x86_64"
)
export type AcpPlatform = typeof AcpPlatform.Type

export const AcpDistribution = Schema.Struct({
  npx: Schema.optional(
    Schema.Struct({
      package: Schema.String,
      args: Schema.optional(Schema.Array(Schema.String)),
    })
  ),
  binary: Schema.optional(
    Schema.Record({
      key: AcpPlatform,
      value: Schema.Struct({
        archive: Schema.String,
        cmd: Schema.String,
      }),
    })
  ),
})
export type AcpDistribution = typeof AcpDistribution.Type

// ============ AGENT CONFIGURATION (ACP client setup) ============

export const AgentConfiguration = Schema.Struct({
  id: Schema.String,
  companyId: Schema.String,
  name: Schema.String,
  registryAgentId: Schema.String,
  registryVersion: Schema.String,
  distribution: AcpDistribution,
  authMethodId: Schema.NullOr(Schema.String),
  envOverrides: Schema.Record({ key: Schema.String, value: Schema.String }),
  argsOverrides: Schema.Array(Schema.String),
  createdAt: Schema.String,
  updatedAt: Schema.String,
})
export type AgentConfiguration = typeof AgentConfiguration.Type

// ============ AGENTS (employees) ============

export const Agent = Schema.Struct({
  id: Schema.String,
  companyId: Schema.String,
  name: Schema.String,
  role: Schema.String,
  rolePrompt: Schema.String,
  agentConfigurationId: Schema.NullOr(Schema.String),
  status: AgentStatus,
  avatarLetter: Schema.String,
  reportsTo: Schema.NullOr(Schema.String),
  directReports: Schema.Array(Schema.String),
  createdAt: Schema.String,
  updatedAt: Schema.String,
})
export type Agent = typeof Agent.Type

// ============ MCP SERVER REFS ============

export const McpServerRef = Schema.Struct({
  id: Schema.String,
  agentId: Schema.String,
  name: Schema.String,
  command: Schema.String,
  args: Schema.Array(Schema.String),
  env: Schema.Record({ key: Schema.String, value: Schema.String }),
  createdAt: Schema.String,
})
export type McpServerRef = typeof McpServerRef.Type

// ============ PROJECTS ============

export const Project = Schema.Struct({
  id: Schema.String,
  companyId: Schema.String,
  name: Schema.String,
  slug: Schema.String,
  createdAt: Schema.String,
})
export type Project = typeof Project.Type

// ============ ISSUES ============

export const ToolCall = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  input: Schema.Unknown,
  output: Schema.Unknown,
  durationMs: Schema.Number,
  success: Schema.Boolean,
  error: Schema.NullOr(Schema.String),
  timestamp: Schema.String,
})
export type ToolCall = typeof ToolCall.Type

export const PlanEntry = Schema.Struct({
  priority: Schema.String,
  content: Schema.String,
  status: Schema.optional(Schema.String),
})
export type PlanEntry = typeof PlanEntry.Type

export const MessageBlock = Schema.Union(
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("text"),
    content: Schema.String,
    streaming: Schema.Boolean,
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("thought"),
    content: Schema.String,
    streaming: Schema.Boolean,
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("tool_call"),
    toolCallId: Schema.String,
    streaming: Schema.Boolean,
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("plan"),
    entries: Schema.Array(PlanEntry),
    streaming: Schema.Boolean,
  })
)
export type MessageBlock = typeof MessageBlock.Type

export const Message = Schema.Struct({
  id: Schema.String,
  issueId: Schema.String,
  authorId: Schema.String,
  authorType: Schema.Literal("agent", "human", "system"),
  content: Schema.String,
  blocks: Schema.Array(MessageBlock),
  toolCalls: Schema.Array(ToolCall),
  createdAt: Schema.String,
})
export type Message = typeof Message.Type

/**
 * Sentinel id representing the human Board (the user themselves) in places
 * where an assignee or message target can be either an Agent or the human.
 * Stored as a string so it can live in the same `assigneeIds` array as
 * agent ids without needing a tagged union.
 */
export const BOARD_ASSIGNEE_ID = "human-board"

export const Issue = Schema.Struct({
  id: Schema.String,
  companyId: Schema.String,
  identifier: Schema.String,
  title: Schema.String,
  description: Schema.String,
  status: IssueStatus,
  priority: Priority,
  rank: Schema.Number,
  assigneeIds: Schema.Array(Schema.String),
  projectId: Schema.NullOr(Schema.String),
  parentId: Schema.NullOr(Schema.String),
  labels: Schema.Array(Schema.String),
  estimate: Schema.NullOr(Schema.Number),
  dueDate: Schema.NullOr(Schema.String),
  startedAt: Schema.NullOr(Schema.String),
  completedAt: Schema.NullOr(Schema.String),
  cancelledAt: Schema.NullOr(Schema.String),
  archivedAt: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  updatedAt: Schema.String,
})
export type Issue = typeof Issue.Type

export const IssueRelationType = Schema.Literal("blocks", "blocked_by", "related", "duplicates")
export type IssueRelationType = typeof IssueRelationType.Type

export const IssueStoredRelationType = Schema.Literal("blocks", "related", "duplicates")
export type IssueStoredRelationType = typeof IssueStoredRelationType.Type

export const IssueRelation = Schema.Struct({
  id: Schema.String,
  companyId: Schema.String,
  sourceIssueId: Schema.String,
  targetIssueId: Schema.String,
  type: IssueStoredRelationType,
  createdAt: Schema.String,
})
export type IssueRelation = typeof IssueRelation.Type

export const IssueResolvedRelation = Schema.Struct({
  id: Schema.String,
  type: IssueRelationType,
  issue: Issue,
  createdAt: Schema.String,
})
export type IssueResolvedRelation = typeof IssueResolvedRelation.Type

// ============ ISSUE REQUEST/RESPONSE BODIES ============

export const IssueCreateBody = Schema.Struct({
  title: Schema.String.pipe(Schema.minLength(1)),
  description: Schema.optional(Schema.String),
  status: Schema.optional(IssueStatus),
  priority: Schema.optional(Priority),
  assigneeIds: Schema.optional(Schema.Array(Schema.String)),
  projectId: Schema.optional(Schema.NullOr(Schema.String)),
  parentId: Schema.optional(Schema.NullOr(Schema.String)),
  labels: Schema.optional(Schema.Array(Schema.String)),
  estimate: Schema.optional(Schema.NullOr(Schema.Number)),
  dueDate: Schema.optional(Schema.NullOr(Schema.String)),
})
export type IssueCreateBody = typeof IssueCreateBody.Type

export const IssueUpdateBody = Schema.Struct({
  title: Schema.optional(Schema.String.pipe(Schema.minLength(1))),
  description: Schema.optional(Schema.String),
  status: Schema.optional(IssueStatus),
  priority: Schema.optional(Priority),
  assigneeIds: Schema.optional(Schema.Array(Schema.String)),
  projectId: Schema.optional(Schema.NullOr(Schema.String)),
  parentId: Schema.optional(Schema.NullOr(Schema.String)),
  labels: Schema.optional(Schema.Array(Schema.String)),
  estimate: Schema.optional(Schema.NullOr(Schema.Number)),
  dueDate: Schema.optional(Schema.NullOr(Schema.String)),
  archivedAt: Schema.optional(Schema.NullOr(Schema.String)),
})
export type IssueUpdateBody = typeof IssueUpdateBody.Type

export const IssueBulkUpdateBody = Schema.Struct({
  issueIds: Schema.Array(Schema.String),
  patch: Schema.optional(IssueUpdateBody),
  addAssigneeIds: Schema.optional(Schema.Array(Schema.String)),
  removeAssigneeIds: Schema.optional(Schema.Array(Schema.String)),
  addLabels: Schema.optional(Schema.Array(Schema.String)),
  removeLabels: Schema.optional(Schema.Array(Schema.String)),
  archive: Schema.optional(Schema.Boolean),
})
export type IssueBulkUpdateBody = typeof IssueBulkUpdateBody.Type

export const IssueBulkDeleteBody = Schema.Struct({
  issueIds: Schema.Array(Schema.String),
})
export type IssueBulkDeleteBody = typeof IssueBulkDeleteBody.Type

export const IssueReorderBody = Schema.Struct({
  status: IssueStatus,
  orderedIssueIds: Schema.Array(Schema.String),
})
export type IssueReorderBody = typeof IssueReorderBody.Type

export const IssueRelationCreateBody = Schema.Struct({
  type: IssueRelationType,
  issueId: Schema.String,
})
export type IssueRelationCreateBody = typeof IssueRelationCreateBody.Type

export const IssueDuplicateBody = Schema.Struct({
  title: Schema.optional(Schema.String.pipe(Schema.minLength(1))),
})
export type IssueDuplicateBody = typeof IssueDuplicateBody.Type

export const IssueSortField = Schema.Literal(
  "rank",
  "created",
  "updated",
  "priority",
  "identifier",
  "dueDate"
)
export type IssueSortField = typeof IssueSortField.Type

export const SortDirection = Schema.Literal("asc", "desc")
export type SortDirection = typeof SortDirection.Type

// ============ HIRE PROPOSALS ============

export const HireProposalStatus = Schema.Literal("pending", "approved", "rejected")
export type HireProposalStatus = typeof HireProposalStatus.Type

export const HireProposal = Schema.Struct({
  id: Schema.String,
  companyId: Schema.String,
  proposedByAgentId: Schema.NullOr(Schema.String),
  name: Schema.String,
  role: Schema.String,
  rolePrompt: Schema.String,
  agentConfigurationId: Schema.NullOr(Schema.String),
  reportsTo: Schema.NullOr(Schema.String),
  rationale: Schema.NullOr(Schema.String),
  status: HireProposalStatus,
  createdAt: Schema.String,
  decidedAt: Schema.NullOr(Schema.String),
  decidedBy: Schema.NullOr(Schema.String),
})
export type HireProposal = typeof HireProposal.Type

// ============ PLAN PROPOSALS (autonomous decomposition) ============

export const PlanProposalStatus = Schema.Literal("pending", "approved", "rejected")
export type PlanProposalStatus = typeof PlanProposalStatus.Type

/** One proposed sub-task. `suggestedAssigneeId` is an agent id (or null). */
export const PlanNode = Schema.Struct({
  title: Schema.String,
  description: Schema.optional(Schema.String),
  suggestedAssigneeId: Schema.NullOr(Schema.String),
  /** Optional "done when…" check the human verifies at the merge gate. */
  acceptanceCriteria: Schema.optional(Schema.String),
})
export type PlanNode = typeof PlanNode.Type

/** A dependency edge: node `fromIndex` blocks node `toIndex` (indices into `nodes`). */
export const PlanEdge = Schema.Struct({
  fromIndex: Schema.Number,
  toIndex: Schema.Number,
})
export type PlanEdge = typeof PlanEdge.Type

/**
 * A decomposition an orchestrator agent proposes for a root issue. The human
 * approves or rejects it in the Inbox; on approval the platform fans the nodes
 * out into child issues + `blocks` edges and the Scheduler executes them.
 */
export const PlanProposal = Schema.Struct({
  id: Schema.String,
  companyId: Schema.String,
  rootIssueId: Schema.String,
  proposedByAgentId: Schema.NullOr(Schema.String),
  nodes: Schema.Array(PlanNode),
  edges: Schema.Array(PlanEdge),
  /** Intake: the minimal things the agent needs FROM the human to proceed
   *  (credentials, decisions, brand assets). Empty = fully self-sufficient. */
  requiredFromUser: Schema.Array(Schema.String),
  /** Intake: the concrete deliverables the human expects at the end. */
  deliverables: Schema.Array(Schema.String),
  rationale: Schema.NullOr(Schema.String),
  status: PlanProposalStatus,
  rejectionNote: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  decidedAt: Schema.NullOr(Schema.String),
  decidedBy: Schema.NullOr(Schema.String),
})
export type PlanProposal = typeof PlanProposal.Type

// ============ MERGE PROPOSALS (autonomous aggregation gate) ============

export const MergeProposalStatus = Schema.Literal("pending", "approved", "rejected")
export type MergeProposalStatus = typeof MergeProposalStatus.Type

/**
 * When every child of a parent issue resolves, control returns to the parent.
 * If the parent isn't set to auto-complete (no `auto-merge` label), the
 * orchestrator posts a MergeProposal — an integration summary the human
 * approves (parent → done) or rejects (reopen specific children).
 */
export const MergeProposal = Schema.Struct({
  id: Schema.String,
  companyId: Schema.String,
  rootIssueId: Schema.String,
  proposedByAgentId: Schema.NullOr(Schema.String),
  summary: Schema.String,
  childIssueIds: Schema.Array(Schema.String),
  status: MergeProposalStatus,
  rejectionNote: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  decidedAt: Schema.NullOr(Schema.String),
  decidedBy: Schema.NullOr(Schema.String),
})
export type MergeProposal = typeof MergeProposal.Type

/** Label on a parent issue that opts it into auto-completion when all children resolve. */
export const AUTO_MERGE_LABEL = "auto-merge"

/**
 * Label that puts an orchestration on full autopilot: plan proposals are
 * auto-approved (no human plan gate) and the merge auto-completes — a task runs
 * end-to-end with zero human touches. Opt-in per root issue.
 */
export const AUTOPILOT_LABEL = "autopilot"

/**
 * Company-level default safeguard posture, used when an issue carries no
 * autonomy label. `gated` = approve plan + merge; `auto-merge` = approve plan
 * only; `autopilot` = zero human gates. A per-issue label always overrides this.
 */
export const AutonomyMode = Schema.Literal("gated", "auto-merge", "autopilot")
export type AutonomyMode = typeof AutonomyMode.Type

// ============ GOALS ============

export const Goal = Schema.Struct({
  id: Schema.String,
  companyId: Schema.String,
  title: Schema.String,
  description: Schema.NullOr(Schema.String),
  scope: GoalScope,
  status: GoalStatus,
  ownerId: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
})
export type Goal = typeof Goal.Type

// ============ RUNS ============

export const Run = Schema.Struct({
  id: Schema.String,
  agentId: Schema.String,
  issueId: Schema.String,
  status: RunStatus,
  stopReason: Schema.NullOr(RunStopReason),
  acpSessionId: Schema.NullOr(Schema.String),
  startedAt: Schema.String,
  endedAt: Schema.NullOr(Schema.String),
  toolCallCount: Schema.Number,
  errorMessage: Schema.NullOr(Schema.String),
})
export type Run = typeof Run.Type

// ============ RUN EVENTS (streamed via SSE) ============

export const RunEvent = Schema.Union(
  Schema.Struct({
    type: Schema.Literal("message_started"),
    runId: Schema.String,
    messageId: Schema.String,
    issueId: Schema.String,
    timestamp: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("message_chunk"),
    runId: Schema.String,
    messageId: Schema.String,
    delta: Schema.String,
    timestamp: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("message_completed"),
    runId: Schema.String,
    messageId: Schema.String,
    timestamp: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("tool_call_started"),
    runId: Schema.String,
    toolCallId: Schema.String,
    name: Schema.String,
    input: Schema.Unknown,
    timestamp: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("tool_call_completed"),
    runId: Schema.String,
    toolCallId: Schema.String,
    output: Schema.Unknown,
    durationMs: Schema.Number,
    timestamp: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("tool_call_failed"),
    runId: Schema.String,
    toolCallId: Schema.String,
    error: Schema.String,
    durationMs: Schema.Number,
    timestamp: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("run_completed"),
    runId: Schema.String,
    stopReason: RunStopReason,
    timestamp: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("run_failed"),
    runId: Schema.String,
    error: Schema.String,
    timestamp: Schema.String,
  })
)
export type RunEvent = typeof RunEvent.Type

// ============ COSTS ============

export const CostSummary = Schema.Struct({
  totalSpend: Schema.Number,
  inputTokens: Schema.Number,
  outputTokens: Schema.Number,
  cachedTokens: Schema.Number,
  budgetLimit: Schema.NullOr(Schema.Number),
})
export type CostSummary = typeof CostSummary.Type

// ============ ACTIVITY BY DAY ============

export const DailyRunStats = Schema.Struct({
  date: Schema.String,
  runs: Schema.Number,
  toolCalls: Schema.Number,
})
export type DailyRunStats = typeof DailyRunStats.Type

// ============ ACTIVITY ============

export const ActivityEntry = Schema.Struct({
  id: Schema.String,
  companyId: Schema.String,
  actorId: Schema.String,
  actorType: Schema.Literal("agent", "human", "system"),
  actorName: Schema.String,
  action: Schema.String,
  targetType: Schema.NullOr(Schema.String),
  targetId: Schema.NullOr(Schema.String),
  targetName: Schema.NullOr(Schema.String),
  timestamp: Schema.String,
})
export type ActivityEntry = typeof ActivityEntry.Type

// ============ ACP REGISTRY (raw passthrough) ============

export const AcpRegistryAgent = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  version: Schema.String,
  description: Schema.optional(Schema.String),
  repository: Schema.optional(Schema.String),
  website: Schema.optional(Schema.String),
  authors: Schema.optional(Schema.Array(Schema.String)),
  license: Schema.optional(Schema.String),
  icon: Schema.optional(Schema.String),
  distribution: AcpDistribution,
})
export type AcpRegistryAgent = typeof AcpRegistryAgent.Type

export const AcpRegistry = Schema.Struct({
  version: Schema.String,
  agents: Schema.Array(AcpRegistryAgent),
})
export type AcpRegistry = typeof AcpRegistry.Type

// ============ MULTI-COMPANY WIRE PROTOCOL ============

/**
 * Sent by the dashboard on every API request; read by the backend middleware
 * to scope the request to a company. EventSource doesn't allow custom headers,
 * so SSE routes fall back to `?company=` (see PAPERCLIP_COMPANY_QUERY).
 */
export const PAPERCLIP_COMPANY_HEADER = "X-Paperclip-Company"
export const PAPERCLIP_COMPANY_QUERY = "company"

// ============ API ROUTES ============

export const PAPERCLIP_API = {
  company: {
    get: { path: "/company", method: "GET" as const },
    update: { path: "/company", method: "PATCH" as const },
  },
  companies: {
    list: { path: "/companies", method: "GET" as const },
    create: { path: "/companies", method: "POST" as const },
    getBySlug: { path: "/companies/:slug", method: "GET" as const },
  },
  agentConfigurations: {
    list: { path: "/agent-configurations", method: "GET" as const },
    get: { path: "/agent-configurations/:configId", method: "GET" as const },
    create: { path: "/agent-configurations", method: "POST" as const },
    update: { path: "/agent-configurations/:configId", method: "PATCH" as const },
    delete: { path: "/agent-configurations/:configId", method: "DELETE" as const },
  },
  agents: {
    list: { path: "/agents", method: "GET" as const },
    get: { path: "/agents/:agentId", method: "GET" as const },
    create: { path: "/agents", method: "POST" as const },
    update: { path: "/agents/:agentId", method: "PATCH" as const },
    delete: { path: "/agents/:agentId", method: "DELETE" as const },
    pause: { path: "/agents/:agentId/pause", method: "POST" as const },
    resume: { path: "/agents/:agentId/resume", method: "POST" as const },
  },
  mcpServers: {
    list: { path: "/agents/:agentId/mcp-servers", method: "GET" as const },
    create: { path: "/agents/:agentId/mcp-servers", method: "POST" as const },
    delete: { path: "/agents/:agentId/mcp-servers/:mcpId", method: "DELETE" as const },
  },
  issues: {
    list: { path: "/issues", method: "GET" as const },
    get: { path: "/issues/:issueId", method: "GET" as const },
    create: { path: "/issues", method: "POST" as const },
    update: { path: "/issues/:issueId", method: "PATCH" as const },
    delete: { path: "/issues/:issueId", method: "DELETE" as const },
    bulkUpdate: { path: "/issues/bulk", method: "PATCH" as const },
    bulkDelete: { path: "/issues/bulk-delete", method: "POST" as const },
    reorder: { path: "/issues/reorder", method: "POST" as const },
    duplicate: { path: "/issues/:issueId/duplicate", method: "POST" as const },
    relations: { path: "/issues/:issueId/relations", method: "GET" as const },
    addRelation: { path: "/issues/:issueId/relations", method: "POST" as const },
    deleteRelation: { path: "/issues/:issueId/relations/:relationId", method: "DELETE" as const },
    messages: { path: "/issues/:issueId/messages", method: "GET" as const },
    addMessage: { path: "/issues/:issueId/messages", method: "POST" as const },
  },
  projects: {
    list: { path: "/projects", method: "GET" as const },
    get: { path: "/projects/:projectId", method: "GET" as const },
    create: { path: "/projects", method: "POST" as const },
  },
  goals: {
    list: { path: "/goals", method: "GET" as const },
    get: { path: "/goals/:goalId", method: "GET" as const },
    create: { path: "/goals", method: "POST" as const },
  },
  runs: {
    list: { path: "/runs", method: "GET" as const },
    get: { path: "/runs/:runId", method: "GET" as const },
    start: { path: "/agents/:agentId/runs", method: "POST" as const },
    cancel: { path: "/runs/:runId/cancel", method: "POST" as const },
    events: { path: "/runs/:runId/events", method: "GET" as const },
    daily: { path: "/runs/stats/daily", method: "GET" as const },
    mintMcpToken: { path: "/runs/:runId/mcp-token", method: "POST" as const },
  },
  hireProposals: {
    list: { path: "/hire-proposals", method: "GET" as const },
    get: { path: "/hire-proposals/:proposalId", method: "GET" as const },
    create: { path: "/hire-proposals", method: "POST" as const },
    approve: { path: "/hire-proposals/:proposalId/approve", method: "POST" as const },
    reject: { path: "/hire-proposals/:proposalId/reject", method: "POST" as const },
  },
  activity: {
    list: { path: "/activity", method: "GET" as const },
  },
  acp: {
    registry: { path: "/acp/registry", method: "GET" as const },
    registryAgent: { path: "/acp/registry/:registryAgentId", method: "GET" as const },
  },
} as const
