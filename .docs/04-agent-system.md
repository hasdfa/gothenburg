# Agent System

This document describes how agents are created, configured, executed, and observed.

## What an Agent Is

An agent in Paperclip is the persistent embodiment of an LLM-backed worker. Unlike a chat session, an agent:

- Has a **stable identity** (id, name, role, avatar) across runs.
- Has a **defined adapter** that determines its execution capabilities.
- Has a **place in the org** (`reportsTo`).
- Has **its own budget envelope** (token / dollar caps optional).
- Has a **history** of every issue it touched and every tool call it made.

## Agent Lifecycle

```
            ┌──── pause ─────┐
            │                │
created ─► idle ─► running ─►idle ─► running ─► ...
            │      │
            │      ├─► error ─► idle (after clear)
            │      │
            └──────┴─► (completed work cycle)
```

State transitions:

| From | Event | To |
|------|-------|-----|
| `idle` | Issue assigned & auto-start enabled | `running` |
| `idle` | "Run Heartbeat" button | `running` |
| `running` | Tool calls finish, no further work | `idle` |
| `running` | "Pause" button | `paused` |
| `running` | Tool call throws unrecoverable error | `error` |
| `paused` | "Resume" button | `running` |
| `error` | "Clear error" button | `idle` |

## Adapters

The **adapter** is the runtime that actually executes an agent's tool calls. It is the bridge between Paperclip's domain model and an underlying coding agent.

### v1 Adapters

| Adapter | What it is | Where it runs |
|---------|------------|---------------|
| `Claude Code (local)` | Anthropic's Claude Code CLI, invoked locally | User's machine |
| `Codex (local)` | OpenAI's Codex CLI, invoked locally | User's machine |

### Adapter Contract

An adapter must implement:

```ts
interface Adapter {
  id: string
  name: string
  
  // Start a run for the given agent on the given issue.
  startRun(input: {
    agentId: string
    issueId: string
    instructions: string
    skills: Skill[]
  }): Promise<RunHandle>
  
  // Check the health of the adapter (auth, network, dependencies).
  testEnvironment(): Promise<EnvironmentCheck>
}

interface RunHandle {
  runId: string
  events: AsyncIterable<RunEvent>  // tool calls, messages, status changes
  cancel(): Promise<void>
}
```

### Adapter Selection

Adapter is set when an agent is created and is **not** changed mid-run. To change adapter, the agent must be in `idle` state. Some events that distinguish adapters:

- Pricing differs — costs are computed per-adapter.
- Tool surface differs — `Claude Code` may expose Read/Write/Skill while another adapter exposes a different palette.
- Authentication differs — each adapter has its own credential source.

## Configuration Surface

Each agent has six configuration surfaces, mapped to the tabs on the agent detail page.

### 1. Dashboard (read-only)

Live snapshot of the agent's state — current run, recent issues, stats.

### 2. Instructions

The system prompt that defines the agent's behavior. Markdown supported. Convention:

```md
You are {name}, the {role} of {company.name}.

Your responsibilities:
- ...

Your style:
- ...

Your boundaries:
- never {forbidden action}
- always {required action}
```

The instructions are **prepended** to the adapter's request on every run, so they're always in context.

### 3. Skills

The set of tools the agent is permitted to use. Each skill is a named, scoped capability:

```
Read Files          - file system reads, scoped to whitelist
Write Files         - file system writes, scoped to whitelist
Execute Commands    - shell access, scoped to whitelist
Web Search          - HTTP fetch via search provider
Code Analysis       - AST parsing, lint, etc.
```

Skills are **opt-in**. An agent without the "Write Files" skill cannot mutate the filesystem regardless of what its instructions say. This is a hard guardrail enforced by the adapter, not a soft prompt instruction.

### 4. Configuration

Model and runtime settings:

| Field | Default | Notes |
|-------|---------|-------|
| Adapter | `Claude Code (local)` | See above |
| Model | `claude-sonnet-4` | Adapter-specific |
| Max Tokens | `8192` | Per response cap |
| Temperature | `0.7` | 0 = deterministic, 1 = creative |

### 5. Runs

A list of past runs with status, tool-call count, tokens, cost. Click a run to see its full trace.

### 6. Budget

Token usage and cost breakdown:
- Input Tokens
- Output Tokens
- Cached Tokens
- Total Cost (dollars)

Optional: monthly cap. If set, the agent cannot start a new run when projected cost would exceed the cap.

## Agent Operations

These are the buttons exposed on the agent detail header:

| Button | What it does |
|--------|--------------|
| **Assign Task** | Open issue creation modal pre-assigned to this agent |
| **Run Heartbeat** | Force the agent to check its inbox and pick up new work |
| **Pause** | Suspend any current run; future assignments queue |
| **Resume** | Lift pause |
| **Clear Error** | Visible only when status is `error` |

## Live Activity

When an agent is `running`, the following surfaces update in real time:

1. The dashboard's **Live Agent Activity** card shows its in-progress messages and a collapsible tool-call trace.
2. The agent detail page's **Live run card** shows the current issue and a "View Run" link.
3. The sidebar item shows a green status dot and a `live` badge.
4. The issue detail's chat panel streams new messages as they arrive.

The transport for live updates is a server-sent stream (SSE in v1, WebSocket later). Each event has the shape:

```ts
type RunEvent =
  | { type: "message_started"; messageId: string; issueId: string }
  | { type: "message_chunk"; messageId: string; delta: string }
  | { type: "tool_call_started"; toolCallId: string; name: string; input: unknown }
  | { type: "tool_call_completed"; toolCallId: string; output: unknown; durationMs: number }
  | { type: "tool_call_failed"; toolCallId: string; error: string }
  | { type: "run_completed"; runId: string; cost: number }
  | { type: "run_failed"; runId: string; error: string }
```

The frontend reduces this stream into the UI state — appending tokens to the active message, opening / closing tool-call sections, updating the run card.

## Hierarchy and Delegation

An agent can create issues assigned to its direct reports — that's how delegation works. The CEO agent (Atlas) might create issues for the CTO (Nova), who in turn creates issues for the engineer (Pixel).

Constraints:

- An agent can assign issues only to itself or its `directReports`. (Assigning across the org requires a human in the loop.)
- An agent cannot reassign an issue away from itself once `in_progress` without first changing status to `todo`.
- An agent cannot modify another agent's instructions or skills. Org-level changes are human-only.

## Approval Gates

Some actions require human approval before the agent proceeds. Approvals appear in the **Inbox** (`/inbox`) and on the dashboard's "Pending Approvals" card.

Default approval triggers (configurable per company):

- A run's projected cost exceeds the agent's per-run cap.
- A tool call writes outside the whitelisted file paths.
- A tool call executes a non-whitelisted command.
- An issue is being marked `done` without a reviewer.

When an approval is pending, the agent's status remains `running` but no further tool calls execute. The user clicks Approve / Deny in the inbox; on approve, the run resumes from where it paused.
