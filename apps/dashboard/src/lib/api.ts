import {
  PAPERCLIP_COMPANY_HEADER,
  PAPERCLIP_COMPANY_QUERY,
  type Agent,
  type AgentConfiguration,
  type AutonomyMode,
  type AcpRegistry,
  type AcpRegistryAgent,
  type Company,
  type DailyRunStats,
  type Goal,
  type HireProposal,
  type HireProposalStatus,
  type PlanProposal,
  type PlanProposalStatus,
  type MergeProposal,
  type MergeProposalStatus,
  type Issue,
  type IssueRelation,
  type IssueRelationType,
  type IssueResolvedRelation,
  type IssueStatus,
  type IssueSortField,
  type SortDirection,
  type McpServerRef,
  type Message,
  type Priority,
  type Project,
  type Run,
  type ActivityEntry,
} from "@gothenburg/protocol"

const API_BASE =
  process.env.NEXT_PUBLIC_PAPERCLIP_API_BASE ?? "http://localhost:3001/api"

/** Mirror of the backend Scheduler's OrchestrationStatus (no protocol schema). */
export type OrchestrationStatus = {
  rootId: string
  total: number
  byStatus: Record<IssueStatus, number>
  inFlight: number
  ready: number
  blocked: number
  effort: { runs: number; toolCalls: number; durationMs: number; cost: number }
}

export type SecretMeta = {
  key: string
  kind: string
  note: string | null
  createdAt: string
  updatedAt: string
}

let _companyId: string | null = null

export const setCompanyId = (id: string | null) => {
  _companyId = id
}

export const getCompanyId = (): string | null => _companyId

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {}
  if (body) headers["Content-Type"] = "application/json"
  if (_companyId) headers[PAPERCLIP_COMPANY_HEADER] = _companyId
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  })
  if (!response.ok) {
    const text = await response.text().catch(() => response.statusText)
    throw new Error(`${method} ${path} failed: ${response.status} ${text}`)
  }
  return (await response.json()) as T
}

export type IssueListQuery = {
  status?: IssueStatus[]
  priority?: Priority[]
  assigneeId?: string
  projectId?: string | "none"
  parentId?: string | "none"
  label?: string
  search?: string
  sort?: IssueSortField
  dir?: SortDirection
  archived?: "exclude" | "include" | "only"
  blocked?: boolean
  running?: boolean
  due?: "overdue" | "soon" | "none"
}

const buildIssueListPath = (query?: IssueListQuery): string => {
  if (!query) return "/issues"
  const params = new URLSearchParams()
  query.status?.forEach((s) => params.append("status", s))
  query.priority?.forEach((p) => params.append("priority", p))
  if (query.assigneeId) params.set("assigneeId", query.assigneeId)
  if (query.projectId) params.set("projectId", query.projectId)
  if (query.parentId) params.set("parentId", query.parentId)
  if (query.label) params.set("label", query.label)
  if (query.search) params.set("search", query.search)
  if (query.sort) params.set("sort", query.sort)
  if (query.dir) params.set("dir", query.dir)
  if (query.archived) params.set("archived", query.archived)
  if (query.blocked) params.set("blocked", "true")
  if (query.running) params.set("running", "true")
  if (query.due) params.set("due", query.due)
  const qs = params.toString()
  return qs ? `/issues?${qs}` : "/issues"
}

export const api = {
  companies: {
    list: () => request<Company[]>("GET", "/companies"),
    create: (input: { name: string; slug?: string; mission?: string }) =>
      request<Company>("POST", "/companies", input),
    getBySlug: (slug: string) =>
      request<Company>("GET", `/companies/${encodeURIComponent(slug)}`),
  },
  company: {
    get: () => request<Company>("GET", "/company"),
    update: (patch: Partial<Pick<Company, "name" | "slug" | "mission" | "logoUrl">>) =>
      request<Company>("PATCH", "/company", patch),
    getSettings: () => request<{ autonomyMode: AutonomyMode }>("GET", "/company/settings"),
    setAutonomyMode: (autonomyMode: AutonomyMode) =>
      request<{ autonomyMode: AutonomyMode }>("PATCH", "/company/settings", { autonomyMode }),
  },
  secrets: {
    // Lists metadata only — values are never returned by the API.
    list: () => request<SecretMeta[]>("GET", "/secrets"),
    // Stores a value encrypted at rest. If issueId is given, the requesting
    // human task is auto-completed so dependents unblock. The value is sent
    // once over TLS and never echoed back or logged.
    set: (input: { key: string; value: string; kind?: string; note?: string; issueId?: string }) =>
      request<SecretMeta>("POST", "/secrets", input),
  },
  agentConfigurations: {
    list: () => request<AgentConfiguration[]>("GET", "/agent-configurations"),
    get: (id: string) => request<AgentConfiguration>("GET", `/agent-configurations/${id}`),
    create: (input: {
      name: string
      registryAgentId: string
      registryVersion?: string
      authMethodId?: string | null
      envOverrides?: Record<string, string>
      argsOverrides?: string[]
    }) => request<AgentConfiguration>("POST", "/agent-configurations", input),
    update: (id: string, patch: Partial<AgentConfiguration>) =>
      request<AgentConfiguration>("PATCH", `/agent-configurations/${id}`, patch),
    delete: (id: string) =>
      request<{ ok: boolean }>("DELETE", `/agent-configurations/${id}`),
  },
  agents: {
    list: () => request<Agent[]>("GET", "/agents"),
    get: (id: string) => request<Agent>("GET", `/agents/${id}`),
    create: (input: {
      name: string
      role: string
      rolePrompt?: string
      agentConfigurationId?: string | null
      avatarLetter?: string
      reportsTo?: string | null
    }) => request<Agent>("POST", "/agents", input),
    update: (id: string, patch: Partial<Agent>) => request<Agent>("PATCH", `/agents/${id}`, patch),
    delete: (id: string) => request<{ ok: boolean }>("DELETE", `/agents/${id}`),
    pause: (id: string) => request<Agent>("POST", `/agents/${id}/pause`),
    resume: (id: string) => request<Agent>("POST", `/agents/${id}/resume`),
  },
  mcpServers: {
    list: (agentId: string) =>
      request<McpServerRef[]>("GET", `/agents/${agentId}/mcp-servers`),
    create: (
      agentId: string,
      input: { name: string; command: string; args?: string[]; env?: Record<string, string> }
    ) => request<McpServerRef>("POST", `/agents/${agentId}/mcp-servers`, input),
    delete: (agentId: string, mcpId: string) =>
      request<{ ok: boolean }>("DELETE", `/agents/${agentId}/mcp-servers/${mcpId}`),
  },
  issues: {
    list: (query?: IssueListQuery) => request<Issue[]>("GET", buildIssueListPath(query)),
    get: (id: string) => request<Issue>("GET", `/issues/${id}`),
    create: (input: {
      title: string
      description?: string
      status?: IssueStatus
      priority?: Priority
      assigneeIds?: string[]
      projectId?: string | null
      parentId?: string | null
      labels?: string[]
      estimate?: number | null
      dueDate?: string | null
    }) => request<Issue>("POST", "/issues", input),
    update: (id: string, patch: Partial<Issue>) => request<Issue>("PATCH", `/issues/${id}`, patch),
    delete: (id: string) => request<{ ok: boolean }>("DELETE", `/issues/${id}`),
    bulkUpdate: (input: {
      issueIds: string[]
      patch?: Partial<Issue>
      addAssigneeIds?: string[]
      removeAssigneeIds?: string[]
      addLabels?: string[]
      removeLabels?: string[]
      archive?: boolean
    }) => request<{ issues: Issue[] }>("PATCH", "/issues/bulk", input),
    bulkDelete: (issueIds: string[]) =>
      request<{ ok: boolean; deleted: number }>("POST", "/issues/bulk-delete", { issueIds }),
    reorder: (input: { status: IssueStatus; orderedIssueIds: string[] }) =>
      request<{ issues: Issue[] }>("POST", "/issues/reorder", input),
    duplicate: (id: string, input: { title?: string } = {}) =>
      request<Issue>("POST", `/issues/${id}/duplicate`, input),
    listRelations: (id: string) =>
      request<IssueResolvedRelation[]>("GET", `/issues/${id}/relations`),
    addRelation: (id: string, input: { type: IssueRelationType; issueId: string }) =>
      request("POST", `/issues/${id}/relations`, input),
    deleteRelation: (issueId: string, relationId: string) =>
      request<{ ok: boolean }>("DELETE", `/issues/${issueId}/relations/${relationId}`),
    labels: () => request<string[]>("GET", "/issues/labels"),
    listMessages: (issueId: string) =>
      request<Message[]>("GET", `/issues/${issueId}/messages`),
    addMessage: (
      issueId: string,
      input: {
        authorId: string
        authorType: "agent" | "human" | "system"
        content: string
        targetAssigneeId?: string | null
      }
    ) => request<Message>("POST", `/issues/${issueId}/messages`, input),
  },
  projects: {
    list: () => request<Project[]>("GET", "/projects"),
    get: (id: string) => request<Project>("GET", `/projects/${id}`),
    create: (input: { name: string; slug: string }) =>
      request<Project>("POST", "/projects", input),
  },
  goals: {
    list: () => request<Goal[]>("GET", "/goals"),
    create: (input: {
      title: string
      description?: string
      scope?: "company" | "team" | "project"
    }) => request<Goal>("POST", "/goals", input),
  },
  runs: {
    list: (filter: { agentId?: string; issueId?: string } = {}) => {
      const params = new URLSearchParams()
      if (filter.agentId) params.set("agentId", filter.agentId)
      if (filter.issueId) params.set("issueId", filter.issueId)
      const qs = params.toString()
      return request<Run[]>("GET", `/runs${qs ? `?${qs}` : ""}`)
    },
    get: (id: string) => request<Run>("GET", `/runs/${id}`),
    start: (agentId: string, input: { issueId: string; prompt?: string }) =>
      request<Run>("POST", `/agents/${agentId}/runs`, input),
    cancel: (runId: string) => request<Run>("POST", `/runs/${runId}/cancel`),
    eventsUrl: (runId: string) => {
      // EventSource doesn't allow custom headers, so the company id is passed
      // as a query parameter; the backend middleware accepts either.
      const qs = _companyId ? `?${PAPERCLIP_COMPANY_QUERY}=${encodeURIComponent(_companyId)}` : ""
      return `${API_BASE}/runs/${runId}/events${qs}`
    },
    daily: (days = 14) => request<DailyRunStats[]>("GET", `/runs/stats/daily?days=${days}`),
  },
  activity: {
    list: (filter: { targetType?: string; targetId?: string; limit?: number } = {}) => {
      const params = new URLSearchParams()
      if (filter.targetType) params.set("targetType", filter.targetType)
      if (filter.targetId) params.set("targetId", filter.targetId)
      if (filter.limit) params.set("limit", String(filter.limit))
      const qs = params.toString()
      return request<ActivityEntry[]>("GET", `/activity${qs ? `?${qs}` : ""}`)
    },
  },
  acp: {
    registry: () => request<AcpRegistry>("GET", "/acp/registry"),
    registryAgent: (id: string) =>
      request<AcpRegistryAgent>("GET", `/acp/registry/${id}`),
  },
  hireProposals: {
    list: (status?: HireProposalStatus) => {
      const qs = status ? `?status=${status}` : ""
      return request<HireProposal[]>("GET", `/hire-proposals${qs}`)
    },
    approve: (id: string) =>
      request<{ proposal: HireProposal; agent: Agent }>(
        "POST",
        `/hire-proposals/${id}/approve`
      ),
    reject: (id: string) => request<HireProposal>("POST", `/hire-proposals/${id}/reject`),
  },
  planProposals: {
    list: (status?: PlanProposalStatus) => {
      const qs = status ? `?status=${status}` : ""
      return request<PlanProposal[]>("GET", `/plan-proposals${qs}`)
    },
    approve: (id: string) =>
      request<{ proposal: PlanProposal; issues: Issue[]; orchestration: unknown }>(
        "POST",
        `/plan-proposals/${id}/approve`
      ),
    reject: (id: string, note?: string) =>
      request<{ proposal: PlanProposal; redecomposeRun: string | null }>(
        "POST",
        `/plan-proposals/${id}/reject`,
        note ? { note } : undefined
      ),
  },
  relations: {
    // All blocks-edges for the active company (board DAG visualization).
    list: () => request<IssueRelation[]>("GET", "/relations"),
  },
  orchestrations: {
    get: (rootId: string) => request<OrchestrationStatus>("GET", `/orchestrations/${rootId}`),
    start: (rootId: string) =>
      request<OrchestrationStatus>("POST", "/orchestrations", { rootIssueId: rootId }),
    // Trigger a decompose/replan run by the issue's orchestrator assignee.
    plan: (rootId: string, agentId?: string) =>
      request<{ run: Run }>("POST", `/orchestrations/${rootId}/plan`, agentId ? { agentId } : undefined),
  },
  mergeProposals: {
    list: (status?: MergeProposalStatus) => {
      const qs = status ? `?status=${status}` : ""
      return request<MergeProposal[]>("GET", `/merge-proposals${qs}`)
    },
    approve: (id: string) =>
      request<{ proposal: MergeProposal; issue: Issue }>("POST", `/merge-proposals/${id}/approve`),
    reject: (id: string, note?: string) =>
      request<{ proposal: MergeProposal; reopened: string[] }>(
        "POST",
        `/merge-proposals/${id}/reject`,
        note ? { note } : undefined
      ),
  },
}
