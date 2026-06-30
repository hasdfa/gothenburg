/**
 * Demo simulation types — these mirror the public Mesa SDK surface so the
 * UI can teach the same concepts (changes, bookmarks, conflicts, scopes)
 * without requiring a real S3 backend at demo time.
 */

export type Mode = "100644" | "100755" | "120000"

export type FileEntry = {
  type: "file" | "symlink"
  mode: Mode
  content: string
}

export type Snapshot = Record<string, FileEntry>

export type Conflict = {
  path: string
  base: FileEntry | null
  target: FileEntry | null
  source: FileEntry | null
}

export type Change = {
  id: string
  parents: string[]
  message: string
  authorId: string
  authorName: string
  createdAt: number
  snapshot: Snapshot
  isConflicted: boolean
  conflicts: Conflict[]
}

export type Bookmark = {
  name: string
  changeId: string
  isDefault: boolean
}

export type AgentScope = "read" | "write" | "admin"

export type AgentStatus = "idle" | "working" | "blocked" | "review"

export type Agent = {
  id: string
  name: string
  role: string
  emoji: string
  accent: string
  scope: AgentScope
  branch: string | null
  status: AgentStatus
  activity: string
  lastChangeId: string | null
}

export type EventKind =
  | "read"
  | "write"
  | "delete"
  | "branch.create"
  | "branch.move"
  | "merge"
  | "merge.conflict"
  | "merge.resolve"
  | "info"
  | "blocked"

export type EventEntry = {
  id: string
  agentId: string
  kind: EventKind
  detail: string
  path?: string
  timestamp: number
  changeId?: string
}

export type WorkspaceState = {
  changes: Record<string, Change>
  bookmarks: Bookmark[]
  agents: Agent[]
  events: EventEntry[]
  selectedAgentId: string | null
  selectedPath: string | null
  pendingConflictChangeId: string | null
}

export type ScenarioStep = {
  agentId: string
  description: string
  perform: (state: WorkspaceState) => WorkspaceState
}

export type Scenario = {
  id: string
  title: string
  summary: string
  steps: ScenarioStep[]
}
