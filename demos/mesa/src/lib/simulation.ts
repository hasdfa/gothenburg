import type {
  Agent,
  Bookmark,
  Change,
  Conflict,
  EventEntry,
  EventKind,
  FileEntry,
  Mode,
  Snapshot,
  WorkspaceState,
} from "./types"

export const ROOT_CHANGE_ID = "z".repeat(32)

let counter = 0
const stableId = (prefix: string) => {
  counter += 1
  return `${prefix}${counter.toString(36).padStart(6, "0")}`
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

const file = (content: string, mode: Mode = "100644"): FileEntry => ({
  type: mode === "120000" ? "symlink" : "file",
  mode,
  content,
})

const initialFiles: Snapshot = {
  "legal/msa/omega-msa.md": file(
    [
      "# Master Service Agreement — Omega",
      "",
      "## 1. Term",
      "Initial term: 24 months. Auto-renews unless either party gives 60 days notice.",
      "",
      "## 2. Liability",
      "Mutual cap at fees paid in the prior 12 months.",
      "",
      "## 3. IP",
      "Customer owns deliverables on payment.",
    ].join("\n"),
  ),
  "claims/2026/Q2/claim-1842.json": file(
    JSON.stringify(
      {
        id: "1842",
        status: "open",
        notes: ["initial intake recorded"],
        amount: 12_400,
      },
      null,
      2,
    ),
  ),
  "claims/2026/Q2/claim-1842-attachments.txt": file(
    ["receipts.pdf", "police-report.pdf"].join("\n"),
  ),
  "audit/quarterly/internal-controls.md": file(
    [
      "# Internal Controls Q2",
      "",
      "- Access reviews: pending",
      "- Vendor audits: scheduled",
      "- Production access: SOC2 logging healthy",
    ].join("\n"),
  ),
  "audit/quarterly/evidence/access-review.csv": file(
    "name,role,access_level\nAva,Engineer,read\nBen,Auditor,read\n",
  ),
}

const buildRootChange = (): Change => ({
  id: ROOT_CHANGE_ID,
  parents: [],
  message: "initial workspace",
  authorId: "system",
  authorName: "Mesa",
  createdAt: 0,
  snapshot: clone(initialFiles),
  isConflicted: false,
  conflicts: [],
})

export const initialAgents: Agent[] = [
  {
    id: "legal",
    name: "Legal Drafter",
    role: "Edits contracts on a writable branch.",
    emoji: "⚖︎",
    accent: "var(--accent-legal)",
    scope: "write",
    branch: "main",
    status: "idle",
    activity: "Awaiting instruction. Mounted main read-only.",
    lastChangeId: null,
  },
  {
    id: "claims",
    name: "Claims Triage",
    role: "Updates claim files in parallel.",
    emoji: "✦",
    accent: "var(--accent-claims)",
    scope: "write",
    branch: "main",
    status: "idle",
    activity: "Watching the claims directory.",
    lastChangeId: null,
  },
  {
    id: "audit",
    name: "Audit Reviewer",
    role: "Read-only oversight across all branches.",
    emoji: "◎",
    accent: "var(--accent-audit)",
    scope: "read",
    branch: "main",
    status: "idle",
    activity: "Mounted ro. Cannot mutate any path.",
    lastChangeId: null,
  },
  {
    id: "operator",
    name: "Operator",
    role: "Approves merges and resolves conflicts.",
    emoji: "✻",
    accent: "var(--accent-operator)",
    scope: "admin",
    branch: "main",
    status: "idle",
    activity: "Standing by for review tasks.",
    lastChangeId: null,
  },
]

export const createInitialState = (): WorkspaceState => {
  const root = buildRootChange()
  return {
    changes: { [root.id]: root },
    bookmarks: [{ name: "main", changeId: root.id, isDefault: true }],
    agents: initialAgents.map((agent) => ({ ...agent })),
    events: [
      {
        id: stableId("ev"),
        agentId: "system",
        kind: "info",
        detail: "Mesa engine ready. main bookmark points at root change.",
        timestamp: Date.now(),
      },
    ],
    selectedAgentId: "legal",
    selectedPath: "legal/msa/omega-msa.md",
    pendingConflictChangeId: null,
  }
}

const findBookmark = (state: WorkspaceState, name: string) =>
  state.bookmarks.find((bookmark) => bookmark.name === name)

const ensureBookmark = (state: WorkspaceState, name: string) => {
  const bookmark = findBookmark(state, name)
  if (!bookmark) {
    throw new Error(`Bookmark ${name} not found`)
  }
  return bookmark
}

const getChange = (state: WorkspaceState, id: string) => {
  const change = state.changes[id]
  if (!change) {
    throw new Error(`Change ${id} not found`)
  }
  return change
}

const updateBookmark = (
  state: WorkspaceState,
  name: string,
  changeId: string,
): WorkspaceState => ({
  ...state,
  bookmarks: state.bookmarks.map((bookmark) =>
    bookmark.name === name ? { ...bookmark, changeId } : bookmark,
  ),
})

const upsertChange = (state: WorkspaceState, change: Change): WorkspaceState => ({
  ...state,
  changes: { ...state.changes, [change.id]: change },
})

const updateAgent = (
  state: WorkspaceState,
  agentId: string,
  patch: Partial<Agent>,
): WorkspaceState => ({
  ...state,
  agents: state.agents.map((agent) =>
    agent.id === agentId ? { ...agent, ...patch } : agent,
  ),
})

const recordEvent = (
  state: WorkspaceState,
  agentId: string,
  kind: EventKind,
  detail: string,
  extras: { path?: string; changeId?: string } = {},
): WorkspaceState => ({
  ...state,
  events: [
    ...state.events,
    {
      id: stableId("ev"),
      agentId,
      kind,
      detail,
      timestamp: Date.now(),
      ...extras,
    },
  ],
})

const collectAncestors = (state: WorkspaceState, startId: string): string[] => {
  const visited = new Set<string>()
  const order: string[] = []
  const queue = [startId]
  while (queue.length > 0) {
    const id = queue.shift()!
    if (visited.has(id)) {
      continue
    }
    visited.add(id)
    order.push(id)
    const change = state.changes[id]
    if (change) {
      queue.push(...change.parents)
    }
  }
  return order
}

const findMergeBase = (state: WorkspaceState, leftId: string, rightId: string) => {
  const leftAncestors = new Set(collectAncestors(state, leftId))
  for (const id of collectAncestors(state, rightId)) {
    if (leftAncestors.has(id)) {
      return id
    }
  }
  return ROOT_CHANGE_ID
}

const filesEqual = (a: FileEntry | undefined, b: FileEntry | undefined) =>
  Boolean(a) === Boolean(b) &&
  a?.content === b?.content &&
  a?.mode === b?.mode &&
  a?.type === b?.type

export const head = (state: WorkspaceState, branch: string) =>
  getChange(state, ensureBookmark(state, branch).changeId)

export const fileAt = (state: WorkspaceState, branch: string, path: string) =>
  head(state, branch).snapshot[path]

export const branchSummary = (state: WorkspaceState, branch: string) => {
  const bookmark = findBookmark(state, branch)
  if (!bookmark) {
    return null
  }
  const change = getChange(state, bookmark.changeId)
  return {
    bookmark,
    change,
    fileCount: Object.keys(change.snapshot).length,
  }
}

const ensureWritable = (state: WorkspaceState, agentId: string, branch: string) => {
  const agent = state.agents.find((entry) => entry.id === agentId)
  if (!agent) {
    throw new Error(`Agent ${agentId} not found`)
  }
  if (agent.scope === "read") {
    return {
      state: recordEvent(
        updateAgent(state, agentId, { status: "blocked", activity: `EROFS — ${branch} is mounted read-only.` }),
        agentId,
        "blocked",
        `Refused write on ${branch}: agent is mounted read-only.`,
      ),
      blocked: true,
    } as const
  }

  // If the agent is on the bookmark head, lazily fork a writable change.
  const head = ensureBookmark(state, branch)
  let nextState = state

  if (agent.lastChangeId === null || agent.lastChangeId === head.changeId) {
    const baseChange = getChange(nextState, head.changeId)
    const forked: Change = {
      id: stableId("c"),
      parents: [head.changeId],
      message: `Working session for ${agent.name}`,
      authorId: agent.id,
      authorName: agent.name,
      createdAt: Date.now(),
      snapshot: clone(baseChange.snapshot),
      isConflicted: false,
      conflicts: [],
    }
    nextState = upsertChange(nextState, forked)
    nextState = updateAgent(nextState, agentId, {
      lastChangeId: forked.id,
      status: "working",
    })
    nextState = recordEvent(
      nextState,
      agentId,
      "branch.create",
      `forked ${branch} into a writable change`,
      { changeId: forked.id },
    )
  }

  return { state: nextState, blocked: false } as const
}

export const performWrite = (
  state: WorkspaceState,
  agentId: string,
  path: string,
  content: string,
  mode: Mode = "100644",
): WorkspaceState => {
  const agent = state.agents.find((entry) => entry.id === agentId)
  if (!agent || !agent.branch) {
    return state
  }

  const writable = ensureWritable(state, agentId, agent.branch)
  if (writable.blocked) {
    return writable.state
  }

  let nextState = writable.state
  const updatedAgent = nextState.agents.find((entry) => entry.id === agentId)!
  const changeId = updatedAgent.lastChangeId!
  const change = getChange(nextState, changeId)
  const nextSnapshot = { ...change.snapshot, [path]: file(content, mode) }
  const updated: Change = {
    ...change,
    snapshot: nextSnapshot,
    createdAt: Date.now(),
  }
  nextState = upsertChange(nextState, updated)
  nextState = updateAgent(nextState, agentId, {
    activity: `wrote ${path} in ${updatedAgent.branch}`,
  })
  nextState = recordEvent(nextState, agentId, "write", `wrote ${path}`, {
    path,
    changeId,
  })
  return nextState
}

export const performDelete = (
  state: WorkspaceState,
  agentId: string,
  path: string,
): WorkspaceState => {
  const agent = state.agents.find((entry) => entry.id === agentId)
  if (!agent || !agent.branch) {
    return state
  }

  const writable = ensureWritable(state, agentId, agent.branch)
  if (writable.blocked) {
    return writable.state
  }

  let nextState = writable.state
  const updatedAgent = nextState.agents.find((entry) => entry.id === agentId)!
  const changeId = updatedAgent.lastChangeId!
  const change = getChange(nextState, changeId)
  if (!change.snapshot[path]) {
    return nextState
  }
  const nextSnapshot = { ...change.snapshot }
  delete nextSnapshot[path]
  const updated: Change = { ...change, snapshot: nextSnapshot, createdAt: Date.now() }
  nextState = upsertChange(nextState, updated)
  nextState = updateAgent(nextState, agentId, { activity: `deleted ${path}` })
  return recordEvent(nextState, agentId, "delete", `deleted ${path}`, {
    path,
    changeId,
  })
}

export const performRead = (
  state: WorkspaceState,
  agentId: string,
  path: string,
): WorkspaceState => {
  const agent = state.agents.find((entry) => entry.id === agentId)
  if (!agent || !agent.branch) {
    return state
  }
  const exists = Boolean(fileAt(state, agent.branch, path))
  const next = updateAgent(state, agentId, {
    activity: exists ? `read ${path}` : `404 reading ${path}`,
  })
  return recordEvent(next, agentId, "read", exists ? `read ${path}` : `tried to read missing ${path}`, {
    path,
  })
}

export const performBranch = (
  state: WorkspaceState,
  agentId: string,
  branchName: string,
): WorkspaceState => {
  const agent = state.agents.find((entry) => entry.id === agentId)
  if (!agent || !agent.branch) {
    return state
  }
  const existing = findBookmark(state, branchName)
  if (existing) {
    return updateAgent(state, agentId, { branch: branchName, lastChangeId: existing.changeId })
  }

  const writable = ensureWritable(state, agentId, agent.branch)
  if (writable.blocked) {
    return writable.state
  }

  let nextState = writable.state
  const updatedAgent = nextState.agents.find((entry) => entry.id === agentId)!
  const changeId = updatedAgent.lastChangeId!
  nextState = {
    ...nextState,
    bookmarks: [
      ...nextState.bookmarks,
      { name: branchName, changeId, isDefault: false },
    ],
  }
  nextState = updateAgent(nextState, agentId, {
    branch: branchName,
    activity: `created bookmark ${branchName}`,
  })
  return recordEvent(nextState, agentId, "branch.create", `created bookmark ${branchName}`, {
    changeId,
  })
}

export const performCheckout = (
  state: WorkspaceState,
  agentId: string,
  branchName: string,
): WorkspaceState => {
  const bookmark = findBookmark(state, branchName)
  if (!bookmark) {
    return state
  }
  const next = updateAgent(state, agentId, {
    branch: branchName,
    lastChangeId: bookmark.changeId,
    status: "idle",
    activity: `mounted ${branchName}`,
  })
  return recordEvent(next, agentId, "info", `checked out ${branchName}`)
}

export const performPublish = (
  state: WorkspaceState,
  agentId: string,
): WorkspaceState => {
  const agent = state.agents.find((entry) => entry.id === agentId)
  if (!agent || !agent.branch || !agent.lastChangeId) {
    return state
  }
  let nextState = updateBookmark(state, agent.branch, agent.lastChangeId)
  nextState = updateAgent(nextState, agentId, {
    activity: `moved ${agent.branch} to ${agent.lastChangeId.slice(0, 7)}`,
  })
  return recordEvent(
    nextState,
    agentId,
    "branch.move",
    `moved bookmark ${agent.branch} to ${agent.lastChangeId.slice(0, 7)}`,
    { changeId: agent.lastChangeId },
  )
}

export const performMerge = (
  state: WorkspaceState,
  agentId: string,
  target: string,
  source: string,
): WorkspaceState => {
  const agent = state.agents.find((entry) => entry.id === agentId)
  if (!agent || agent.scope === "read") {
    return recordEvent(state, agentId, "blocked", "Read-only agent cannot merge.")
  }
  const targetBookmark = ensureBookmark(state, target)
  const sourceBookmark = ensureBookmark(state, source)
  const baseId = findMergeBase(state, targetBookmark.changeId, sourceBookmark.changeId)
  const baseChange = getChange(state, baseId)
  const targetChange = getChange(state, targetBookmark.changeId)
  const sourceChange = getChange(state, sourceBookmark.changeId)

  const paths = new Set([
    ...Object.keys(baseChange.snapshot),
    ...Object.keys(targetChange.snapshot),
    ...Object.keys(sourceChange.snapshot),
  ])

  const merged: Snapshot = {}
  const conflicts: Conflict[] = []
  for (const path of paths) {
    const base = baseChange.snapshot[path]
    const targetEntry = targetChange.snapshot[path]
    const sourceEntry = sourceChange.snapshot[path]

    if (filesEqual(targetEntry, sourceEntry)) {
      if (targetEntry) {
        merged[path] = targetEntry
      }
      continue
    }
    if (filesEqual(base, targetEntry)) {
      if (sourceEntry) {
        merged[path] = sourceEntry
      }
      continue
    }
    if (filesEqual(base, sourceEntry)) {
      if (targetEntry) {
        merged[path] = targetEntry
      }
      continue
    }

    if (targetEntry) {
      merged[path] = targetEntry
    } else if (sourceEntry) {
      merged[path] = sourceEntry
    }
    conflicts.push({
      path,
      base: base ?? null,
      target: targetEntry ?? null,
      source: sourceEntry ?? null,
    })
  }

  const change: Change = {
    id: stableId("m"),
    parents: [targetBookmark.changeId, sourceBookmark.changeId],
    message: `merge ${source} into ${target}`,
    authorId: agentId,
    authorName: agent.name,
    createdAt: Date.now(),
    snapshot: merged,
    isConflicted: conflicts.length > 0,
    conflicts,
  }

  let nextState = upsertChange(state, change)
  nextState = updateBookmark(nextState, target, change.id)

  if (conflicts.length > 0) {
    nextState = updateAgent(nextState, agentId, {
      branch: target,
      lastChangeId: change.id,
      status: "review",
      activity: `merge ${source}→${target} produced ${conflicts.length} conflict(s)`,
    })
    nextState = recordEvent(
      nextState,
      agentId,
      "merge.conflict",
      `merge ${source} into ${target} produced ${conflicts.length} conflict(s)`,
      { changeId: change.id },
    )
    return { ...nextState, pendingConflictChangeId: change.id }
  }

  nextState = updateAgent(nextState, agentId, {
    branch: target,
    lastChangeId: change.id,
    status: "idle",
    activity: `merged ${source} into ${target}`,
  })
  return recordEvent(
    nextState,
    agentId,
    "merge",
    `merged ${source} into ${target} cleanly`,
    { changeId: change.id },
  )
}

export const resolveConflict = (
  state: WorkspaceState,
  agentId: string,
  path: string,
  take: "target" | "source" | "merge-both",
): WorkspaceState => {
  const changeId = state.pendingConflictChangeId
  if (!changeId) {
    return state
  }
  const change = getChange(state, changeId)
  const conflict = change.conflicts.find((entry) => entry.path === path)
  if (!conflict) {
    return state
  }

  let resolvedFile: FileEntry | null = null
  if (take === "target") {
    resolvedFile = conflict.target
  } else if (take === "source") {
    resolvedFile = conflict.source
  } else {
    const targetContent = conflict.target?.content ?? ""
    const sourceContent = conflict.source?.content ?? ""
    resolvedFile = file(`${targetContent}\n\n--- merged from source ---\n\n${sourceContent}`)
  }

  const nextSnapshot = { ...change.snapshot }
  if (resolvedFile) {
    nextSnapshot[path] = resolvedFile
  } else {
    delete nextSnapshot[path]
  }
  const remaining = change.conflicts.filter((entry) => entry.path !== path)
  const updated: Change = {
    ...change,
    snapshot: nextSnapshot,
    conflicts: remaining,
    isConflicted: remaining.length > 0,
  }
  let nextState = upsertChange(state, updated)
  nextState = recordEvent(
    nextState,
    agentId,
    "merge.resolve",
    `resolved ${path} → ${take === "merge-both" ? "merged both sides" : `take ${take}`}`,
    { path, changeId: updated.id },
  )

  if (remaining.length === 0) {
    nextState = updateAgent(nextState, agentId, {
      status: "idle",
      activity: `cleared conflicts on change ${updated.id.slice(0, 7)}`,
    })
    return { ...nextState, pendingConflictChangeId: null }
  }
  return nextState
}

export const selectPath = (state: WorkspaceState, path: string | null): WorkspaceState => ({
  ...state,
  selectedPath: path,
})

export const selectAgent = (state: WorkspaceState, agentId: string | null): WorkspaceState => ({
  ...state,
  selectedAgentId: agentId,
})

export const allPaths = (state: WorkspaceState) => {
  const paths = new Set<string>()
  for (const change of Object.values(state.changes)) {
    for (const path of Object.keys(change.snapshot)) {
      paths.add(path)
    }
  }
  return Array.from(paths).sort()
}
