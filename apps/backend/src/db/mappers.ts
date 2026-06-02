import type {
  Agent,
  AgentConfiguration,
  Company,
  Goal,
  HireProposal,
  Issue,
  IssueRelation,
  McpServerRef,
  Message,
  MessageBlock,
  Project,
  Run,
  ToolCall,
  ActivityEntry,
  PlanProposal,
  PlanNode,
  PlanEdge,
  MergeProposal,
} from "@gothenburg/protocol"

const safeParse = <T>(json: string, fallback: T): T => {
  try {
    return JSON.parse(json) as T
  } catch {
    return fallback
  }
}

export const mapCompany = (row: any): Company => ({
  id: row.id,
  name: row.name,
  slug: row.slug,
  mission: row.mission,
  logoUrl: row.logo_url,
  createdAt: row.created_at,
})

export const mapAgentConfiguration = (row: any): AgentConfiguration => ({
  id: row.id,
  companyId: row.company_id,
  name: row.name,
  registryAgentId: row.registry_agent_id,
  registryVersion: row.registry_version,
  distribution: safeParse(row.distribution_json, {} as AgentConfiguration["distribution"]),
  authMethodId: row.auth_method_id,
  envOverrides: safeParse(row.env_overrides_json, {}),
  argsOverrides: safeParse(row.args_overrides_json, []),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
})

export const mapAgent = (row: any, directReports: string[] = []): Agent => ({
  id: row.id,
  companyId: row.company_id,
  name: row.name,
  role: row.role,
  rolePrompt: row.role_prompt,
  agentConfigurationId: row.agent_configuration_id,
  status: row.status,
  avatarLetter: row.avatar_letter,
  reportsTo: row.reports_to,
  directReports,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
})

export const mapMcpServer = (row: any): McpServerRef => ({
  id: row.id,
  agentId: row.agent_id,
  name: row.name,
  command: row.command,
  args: safeParse(row.args_json, []),
  env: safeParse(row.env_json, {}),
  createdAt: row.created_at,
})

export const mapProject = (row: any): Project => ({
  id: row.id,
  companyId: row.company_id,
  name: row.name,
  slug: row.slug,
  createdAt: row.created_at,
})

export const mapIssue = (row: any): Issue => ({
  id: row.id,
  companyId: row.company_id,
  identifier: row.identifier,
  title: row.title,
  description: row.description,
  status: row.status,
  priority: row.priority,
  rank: row.rank,
  assigneeIds: safeParse<string[]>(row.assignee_ids_json ?? "[]", []),
  projectId: row.project_id,
  parentId: row.parent_id,
  labels: safeParse(row.labels_json, []),
  estimate: row.estimate,
  dueDate: row.due_date,
  startedAt: row.started_at,
  completedAt: row.completed_at,
  cancelledAt: row.cancelled_at,
  archivedAt: row.archived_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
})

export const mapIssueRelation = (row: any): IssueRelation => ({
  id: row.id,
  companyId: row.company_id,
  sourceIssueId: row.source_issue_id,
  targetIssueId: row.target_issue_id,
  type: row.type,
  createdAt: row.created_at,
})

export const mapToolCall = (row: any): ToolCall => ({
  id: row.id,
  name: row.name,
  input: safeParse(row.input_json, null),
  output: safeParse(row.output_json, null),
  durationMs: row.duration_ms,
  success: !!row.success,
  error: row.error,
  timestamp: row.timestamp,
})

export const mapMessage = (row: any, toolCalls: ToolCall[] = []): Message => {
  const blocks = safeParse<MessageBlock[]>(row.blocks_json ?? "[]", [])
  // Backward compat: if blocks is empty but content has text, synthesize a single text block
  const fallbackBlocks: MessageBlock[] =
    blocks.length === 0 && row.content
      ? [{ id: `${row.id}_legacy`, type: "text", content: row.content, streaming: false }]
      : blocks
  // Derive content from text blocks (keeps the API field useful for callers that want a flat string)
  const derivedContent = fallbackBlocks
    .filter((b): b is Extract<MessageBlock, { type: "text" }> => b.type === "text")
    .map((b) => b.content)
    .join("")
  return {
    id: row.id,
    issueId: row.issue_id,
    authorId: row.author_id,
    authorType: row.author_type,
    content: derivedContent || row.content,
    blocks: fallbackBlocks,
    toolCalls,
    createdAt: row.created_at,
  }
}

export const mapGoal = (row: any): Goal => ({
  id: row.id,
  companyId: row.company_id,
  title: row.title,
  description: row.description,
  scope: row.scope,
  status: row.status,
  ownerId: row.owner_id,
  createdAt: row.created_at,
})

export const mapRun = (row: any): Run => ({
  id: row.id,
  agentId: row.agent_id,
  issueId: row.issue_id,
  status: row.status,
  stopReason: row.stop_reason,
  acpSessionId: row.acp_session_id,
  startedAt: row.started_at,
  endedAt: row.ended_at,
  toolCallCount: row.tool_call_count,
  errorMessage: row.error_message,
})

export const mapPlanProposal = (row: any): PlanProposal => ({
  id: row.id,
  companyId: row.company_id,
  rootIssueId: row.root_issue_id,
  proposedByAgentId: row.proposed_by_agent_id,
  nodes: safeParse<PlanNode[]>(row.nodes_json, []),
  edges: safeParse<PlanEdge[]>(row.edges_json, []),
  requiredFromUser: safeParse<string[]>(row.required_from_user_json, []),
  deliverables: safeParse<string[]>(row.deliverables_json, []),
  rationale: row.rationale,
  status: row.status,
  rejectionNote: row.rejection_note,
  createdAt: row.created_at,
  decidedAt: row.decided_at,
  decidedBy: row.decided_by,
})

export const mapMergeProposal = (row: any): MergeProposal => ({
  id: row.id,
  companyId: row.company_id,
  rootIssueId: row.root_issue_id,
  proposedByAgentId: row.proposed_by_agent_id,
  summary: row.summary,
  childIssueIds: safeParse<string[]>(row.child_issue_ids_json, []),
  status: row.status,
  rejectionNote: row.rejection_note,
  createdAt: row.created_at,
  decidedAt: row.decided_at,
  decidedBy: row.decided_by,
})

export const mapHireProposal = (row: any): HireProposal => ({
  id: row.id,
  companyId: row.company_id,
  proposedByAgentId: row.proposed_by_agent_id,
  name: row.name,
  role: row.role,
  rolePrompt: row.role_prompt,
  agentConfigurationId: row.agent_configuration_id,
  reportsTo: row.reports_to,
  rationale: row.rationale,
  status: row.status,
  createdAt: row.created_at,
  decidedAt: row.decided_at,
  decidedBy: row.decided_by,
})

export const mapActivity = (row: any): ActivityEntry => ({
  id: row.id,
  companyId: row.company_id,
  actorId: row.actor_id,
  actorType: row.actor_type,
  actorName: row.actor_name,
  action: row.action,
  targetType: row.target_type,
  targetId: row.target_id,
  targetName: row.target_name,
  timestamp: row.timestamp,
})
