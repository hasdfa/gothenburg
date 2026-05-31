"use client"

import { Badge } from "@radix-ui/themes"
import type { AgentStatus, IssueStatus, Priority } from "@gothenburg/protocol"

type StatusBadgeProps = {
  status: AgentStatus | IssueStatus | Priority | string
  type?: "agent" | "issue" | "priority"
  size?: "1" | "2" | "3"
}

const agentStatusConfig: Record<AgentStatus, { color: "blue" | "gray" | "yellow" | "red"; label: string }> = {
  running: { color: "blue", label: "Running" },
  idle: { color: "gray", label: "Idle" },
  paused: { color: "yellow", label: "Paused" },
  error: { color: "red", label: "Error" },
}

const issueStatusConfig: Record<IssueStatus, { color: "gray" | "blue" | "purple" | "green"; label: string }> = {
  backlog: { color: "gray", label: "Backlog" },
  todo: { color: "gray", label: "Todo" },
  in_progress: { color: "blue", label: "In Progress" },
  in_review: { color: "purple", label: "In Review" },
  done: { color: "green", label: "Done" },
  cancelled: { color: "gray", label: "Cancelled" },
}

const priorityConfig: Record<Priority, { color: "red" | "orange" | "yellow" | "gray"; label: string }> = {
  critical: { color: "red", label: "Critical" },
  high: { color: "orange", label: "High" },
  medium: { color: "yellow", label: "Medium" },
  low: { color: "gray", label: "Low" },
}

export function StatusBadge({ status, type = "issue", size = "1" }: StatusBadgeProps) {
  let config: { color: string; label: string }

  if (type === "agent") {
    config = agentStatusConfig[status as AgentStatus] || { color: "gray", label: status }
  } else if (type === "priority") {
    config = priorityConfig[status as Priority] || { color: "gray", label: status }
  } else {
    config = issueStatusConfig[status as IssueStatus] || { color: "gray", label: status }
  }

  return (
    <Badge size={size} color={config.color as any}>
      {config.label}
    </Badge>
  )
}
