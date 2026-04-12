export const TASK_STATUSES = [
  { value: "backlog", label: "Backlog", color: "var(--gray-8)" },
  { value: "todo", label: "Todo", color: "var(--gray-11)" },
  { value: "in_progress", label: "In Progress", color: "var(--yellow-9)" },
  { value: "in_review", label: "In Review", color: "var(--blue-9)" },
  { value: "done", label: "Done", color: "var(--green-9)" },
  { value: "cancelled", label: "Cancelled", color: "var(--red-8)" },
] as const

export const TASK_PRIORITIES = [
  { value: "urgent", label: "Urgent", color: "var(--red-9)" },
  { value: "high", label: "High", color: "var(--orange-9)" },
  { value: "medium", label: "Medium", color: "var(--yellow-9)" },
  { value: "low", label: "Low", color: "var(--blue-9)" },
  { value: "none", label: "None", color: "var(--gray-8)" },
] as const

export const MILESTONE_STATUSES = [
  { value: "planning", label: "Planning", color: "var(--gray-8)" },
  { value: "active", label: "Active", color: "var(--blue-9)" },
  { value: "completed", label: "Completed", color: "var(--green-9)" },
  { value: "archived", label: "Archived", color: "var(--orange-8)" },
] as const

export const SESSION_STATUSES = [
  { value: "pending",    label: "Pending",    color: "var(--gray-8)" },
  { value: "running",    label: "Running",    color: "var(--blue-9)" },
  { value: "grading",    label: "Grading",    color: "var(--yellow-9)" },
  { value: "iterating",  label: "Iterating",  color: "var(--orange-9)" },
  { value: "completed",  label: "Completed",  color: "var(--green-9)" },
  { value: "failed",     label: "Failed",     color: "var(--red-9)" },
  { value: "cancelled",  label: "Cancelled",  color: "var(--gray-8)" },
] as const

export const PROVIDER_TYPES = [
  { value: "claude-agent", label: "Claude Agent SDK", color: "var(--iris-9)" },
  { value: "codex",        label: "Codex SDK",        color: "var(--green-9)" },
  { value: "ai-sdk",       label: "Vercel AI SDK",    color: "var(--blue-9)" },
] as const

export const CLAUDE_TOOLS = [
  "Read", "Write", "Edit", "Bash", "Glob", "Grep", "WebSearch", "WebFetch", "Agent",
] as const

export const SESSION_EVENT_TYPES = [
  { value: "status_change",   label: "Status",    icon: "RefreshCw" },
  { value: "tool_call_start", label: "Tool",       icon: "Wrench" },
  { value: "tool_call_end",   label: "Tool Done",  icon: "Check" },
  { value: "stdout",          label: "Output",     icon: "Terminal" },
  { value: "stderr",          label: "Error",      icon: "AlertTriangle" },
  { value: "agent_message",   label: "Message",    icon: "MessageSquare" },
  { value: "error",           label: "Error",      icon: "XCircle" },
  { value: "token_usage",     label: "Tokens",     icon: "Coins" },
] as const
