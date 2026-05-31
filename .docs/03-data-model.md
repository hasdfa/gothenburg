# Data Model

The platform's domain is small but tightly connected. This document describes every entity, its fields, and how it relates to its neighbors. All schemas are defined in `packages/protocol/src/paperclip.ts` using Effect Schema.

## Entity Map

```
                 ┌──────────────┐
                 │   Company    │
                 └──────┬───────┘
        ┌───────────────┼─────────────────┐
        │               │                 │
   ┌────▼────┐     ┌────▼────┐       ┌────▼────┐
   │  Agent  │     │ Project │       │  Goal   │
   └────┬────┘     └────┬────┘       └─────────┘
        │               │
        │ assigneeId    │ projectId
        ▼               ▼
            ┌───────────────┐
            │     Issue     │◄──── parentId (self-ref)
            └───────┬───────┘
                    │
            ┌───────┴────────┐
            ▼                ▼
       ┌─────────┐      ┌─────────┐
       │ Message │      │   Run   │
       └────┬────┘      └─────────┘
            │
            ▼
       ┌─────────┐
       │ToolCall │
       └─────────┘
```

## Status Enums

Status values are intentionally aligned with Linear-style work management. **Do not invent new states without updating the schema.**

```ts
IssueStatus = "backlog" | "todo" | "in_progress" | "in_review" | "done" | "cancelled"
AgentStatus = "idle" | "running" | "paused" | "error"
Priority    = "critical" | "high" | "medium" | "low"
GoalStatus  = "active" | "completed" | "cancelled"
GoalScope   = "company" | "team" | "project"
RunStatus   = "running" | "completed" | "failed" | "cancelled"
```

### Issue lifecycle

```
backlog ─► todo ─► in_progress ─► in_review ─► done
                                              ╲
                                               ╲► cancelled  (reachable from any state)
```

### Agent lifecycle

```
idle ─► running ─► idle      (normal completion)
        │
        ├─► paused ─► running (manual control)
        │
        └─► error  ─► idle    (after retry/clear)
```

### Run lifecycle

```
running ─► completed
        ├─► failed
        └─► cancelled         (user-initiated stop)
```

## Entities

### Company

The tenant. Each instance has exactly one Company in v1.

```ts
type Company = {
  id: string
  name: string                  // "AI Research Labs"
  slug: string                  // "AIR" — used as Issue ID prefix
  mission: string | null        // optional company mission statement
  logoUrl: string | null
  createdAt: string             // ISO 8601
}
```

**Slug** is special: it becomes the prefix on Issue identifiers (`AIR-1`, `AIR-2`...). Two companies cannot share a slug.

### Agent

An AI worker with persistent identity, instructions, and a place in the org.

```ts
type Agent = {
  id: string
  companyId: string
  name: string                  // "Atlas"
  role: string                  // "CEO", "CTO", "Senior Engineer"
  adapter: string               // "Claude Code (local)", "Codex (local)"
  status: AgentStatus
  avatarLetter: string          // 2 chars, displayed in avatar
  reportsTo: string | null      // agent.id of manager
  directReports: string[]       // agent.ids that report to this one
  createdAt: string
  updatedAt: string
}
```

**Adapter** is the integration point — it determines *how* the agent executes. v1 supports `Claude Code (local)` and `Codex (local)`. Future adapters might include cloud-hosted equivalents or domain-specific tools.

The `reportsTo` / `directReports` pair must stay in sync. Adding agent B to A's `directReports` requires setting B's `reportsTo` to A. This is enforced server-side, not client-side.

### Project

A folder for related issues. Lighter-weight than a Goal.

```ts
type Project = {
  id: string
  companyId: string
  name: string                  // "Onboarding"
  slug: string                  // "onboarding" — used in URLs
  createdAt: string
}
```

### Issue

The unit of work. Every meaningful action lives inside an issue.

```ts
type Issue = {
  id: string                    // "iss_001"
  companyId: string
  identifier: string            // "AIR-1" — human-friendly, used in URLs
  title: string
  description: string           // supports markdown
  status: IssueStatus
  priority: Priority
  assigneeId: string | null     // agent.id or human user.id
  projectId: string | null
  parentId: string | null       // for sub-issues
  labels: string[]
  createdAt: string
  updatedAt: string
}
```

**Identifier vs ID**: `id` is the database primary key (`iss_001`). `identifier` is the human-friendly slug (`AIR-1`) and is what appears in URLs and chat references.

**Sub-issues**: an issue's `parentId` points at its parent. There is no explicit `subIssues` field — query the children with `WHERE parent_id = ?`.

### Message

A single utterance in an issue's chat thread. Authored by an agent, a human, or the system.

```ts
type Message = {
  id: string
  issueId: string
  authorId: string
  authorType: "agent" | "human" | "system"
  content: string               // markdown
  toolCalls: ToolCall[]         // tool calls produced *by this message*
  createdAt: string
}
```

A "system" message is auto-generated (e.g. status change announcements). Tool calls are scoped to the message that produced them — that's the unit of "I went and did some work and here's what I did."

### ToolCall

A single invocation of an agent tool — read a file, run a command, search the web.

```ts
type ToolCall = {
  id: string
  name: string                  // "Read", "Write", "Skill"
  input: unknown                // tool-specific
  output: unknown               // tool-specific
  durationMs: number
  success: boolean
  error: string | null
  timestamp: string
}
```

Tool calls are immutable — once recorded, they are part of the audit trail forever.

### Run

A bounded execution session of an agent on an issue.

```ts
type Run = {
  id: string
  agentId: string
  issueId: string
  status: RunStatus
  startedAt: string
  endedAt: string | null
  toolCallCount: number
  inputTokens: number
  outputTokens: number
  cost: number                  // dollars
}
```

A run is opened when an agent starts working on an issue and closed when it stops (completed, failed, or cancelled). Cost is computed as `(inputTokens × inputRate) + (outputTokens × outputRate)` based on the adapter's pricing.

### Goal

A high-level outcome. Issues roll up under goals at the company or project level.

```ts
type Goal = {
  id: string
  companyId: string
  title: string
  description: string | null
  scope: GoalScope              // "company" | "team" | "project"
  status: GoalStatus
  ownerId: string | null        // agent.id of the goal's owner
  createdAt: string
}
```

### ActivityEntry

The audit log. Every state change in the system produces an activity entry.

```ts
type ActivityEntry = {
  id: string
  companyId: string
  actorId: string
  actorType: "agent" | "human" | "system"
  actorName: string             // denormalized for display
  action: string                // "created", "updated", "marked", "assigned"
  targetType: string | null     // "issue", "agent", "project"
  targetId: string | null
  targetName: string | null     // denormalized for display
  timestamp: string
}
```

Denormalized `actorName` and `targetName` mean activity lookups don't need joins. This is intentional — the activity feed is a hot read path.

### CostSummary

A computed view, not a stored entity. Returned by the costs API.

```ts
type CostSummary = {
  totalSpend: number
  inputTokens: number
  outputTokens: number
  cachedTokens: number
  budgetLimit: number | null
}
```

## Identifiers Cheat Sheet

| Entity | DB ID format | Human-facing format |
|--------|--------------|---------------------|
| Company | `comp_001` | (slug) `AIR` |
| Agent | `agent_001` | (name) `Atlas` |
| Project | `proj_001` | (slug) `onboarding` |
| Issue | `iss_001` | (identifier) `AIR-1` |
| Message | `msg_001` | (none) |
| ToolCall | `tc_001` | (none) |
| Run | `run_001` | (short id) `#a1b2` |
| Goal | `goal_001` | (none) |

URLs use the human-facing format (`/issues/AIR-1`, `/projects/onboarding`) but APIs accept either form.

## Invariants

1. Every Issue has a Company. Cross-company references are forbidden.
2. An Agent's `reportsTo` must be an Agent in the same Company, or null.
3. A sub-issue's parent must be in the same Company.
4. Tool calls always belong to a Message; messages always belong to an Issue.
5. A Run is associated with exactly one Issue and one Agent.
6. Status transitions are validated server-side. The client never assumes a transition succeeded — it waits for the server confirmation.
