import type { IssueStatus, Priority } from "@gothenburg/protocol"

export const ISSUE_STATUSES: readonly IssueStatus[] = [
  "backlog",
  "todo",
  "in_progress",
  "in_review",
  "done",
  "cancelled",
]

/** Statuses shown on the kanban board and reachable via the 1–5 shortcuts. */
export const ACTIVE_STATUSES: readonly IssueStatus[] = [
  "backlog",
  "todo",
  "in_progress",
  "in_review",
  "done",
]

export const STATUS_LABEL: Record<IssueStatus, string> = {
  backlog: "Backlog",
  todo: "Todo",
  in_progress: "In Progress",
  in_review: "In Review",
  done: "Done",
  cancelled: "Cancelled",
}

export const PRIORITIES: readonly Priority[] = ["critical", "high", "medium", "low"]

export const PRIORITY_LABEL: Record<Priority, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
}

/** Number-key shortcut → status. Drives the 1–5 shortcuts on list and detail pages. */
export const NUMBER_TO_STATUS: Record<string, IssueStatus> = {
  "1": "backlog",
  "2": "todo",
  "3": "in_progress",
  "4": "in_review",
  "5": "done",
}
