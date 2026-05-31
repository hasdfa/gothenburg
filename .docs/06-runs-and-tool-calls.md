# Runs & Tool Calls

A **run** is what happens when an agent actually executes on an issue. Tool calls are the granular unit inside a run. This document is the bridge between the domain model and the actual work.

## What Is a Run?

A run is a bounded execution session:

- Begins when an agent starts working on an issue.
- Has a single agent and a single issue.
- Streams tool calls as they happen.
- Ends when the agent stops (completed, failed, or cancelled).

A run is **not** the same as an issue. One issue can have many runs over its lifetime — the agent works on it Tuesday, comes back Thursday, comes back the following week. Each visit is a new run.

```
Issue AIR-1
├── Run #a1b2  (2026-05-06 09:00 → 09:14, 23 tool calls, $0.42)
├── Run #c3d4  (2026-05-06 14:30 → 14:32, 4 tool calls, $0.05)
└── Run #e5f6  (2026-05-07 10:15 → ongoing, 11 tool calls so far)
```

## Run Lifecycle

```
                  ┌── cancel ─────────────► cancelled
                  │
running ──────────┼── work finishes ──────► completed
                  │
                  └── unrecoverable error ► failed
```

Triggers for `running`:

- Agent picks up a newly assigned issue.
- User clicks "Run Heartbeat" on the agent.
- A blocker on a queued issue is cleared.
- The agent is `paused`, then `Resume` is clicked.

Triggers for stopping:

- The agent's last message has no further intent (no more tool calls scheduled).
- User clicks "Pause" or "Cancel run."
- An adapter-level error escalates to unrecoverable.
- Cost cap reached and approval denied.

## Run Trace

When you open a run (e.g. `/agents/agent_001/runs/run_abc123`), you see the full trace — every message and every tool call in order. This is the audit surface.

```
Run #a1b2 — Atlas working on AIR-1
Started: 2026-05-06 09:00:23 UTC
Ended:   2026-05-06 09:14:08 UTC (13m 45s)
Cost:    $0.42 (15,700 tokens)

09:00:23  [message] "Let me start by reading the essential files..."
09:00:24  [tool: Read]  CLAUDE.md                       120ms ✓
09:00:24  [tool: Read]  packages/protocol/src/index.ts  85ms  ✓
09:01:02  [message] "I now understand my role. I'll create a hiring plan."
09:01:03  [tool: Skill] DraftHiringPlan                 4500ms ✓
09:08:30  [message] "Plan drafted. Delegating implementation to Pixel."
09:08:31  [tool: CreateIssue] AIR-2                     230ms  ✓
09:14:08  [run completed]
```

## Tool Call Anatomy

A single tool call has:

```ts
type ToolCall = {
  id: string             // tc_001
  name: string           // "Read"
  input: unknown         // { path: "CLAUDE.md" }
  output: unknown        // { content: "..." }
  durationMs: number     // 120
  success: boolean       // true
  error: string | null   // null
  timestamp: string      // ISO 8601
}
```

### The Tool Surface

A tool is not freeform — it's a registered capability. The platform's v1 tools:

| Tool | Purpose | Skill required |
|------|---------|----------------|
| `Read` | Read a file | Read Files |
| `Write` | Write or modify a file | Write Files |
| `Bash` | Execute a shell command | Execute Commands |
| `Skill` | Invoke a registered skill (DraftHiringPlan, RunTests, etc.) | (skill-specific) |
| `Search` | Web search | Web Search |
| `CreateIssue` | Create a new issue | (built-in) |
| `UpdateIssue` | Change status / assignee / labels | (built-in) |
| `Comment` | Add a message to an issue | (built-in) |
| `Mention` | Notify an agent | (built-in) |

Tools that affect state outside the agent's context (e.g. `Write`, `Bash`) are subject to **scope checks**. If the agent's allowlist doesn't permit a path or a command, the tool call fails with `error: "scope_denied"`.

### Tool Call Display

In the chat thread, tool calls are **collapsed by default** into an aggregate label:

```
⚡ Working for 3s · called 2 tools  ▸
```

Click to expand:

```
⚡ Working for 3s · called 2 tools  ▾
   ✓ Read   CLAUDE.md                 120ms
   ✓ Read   packages/protocol/src...  85ms
```

The expanded view shows:

- Success indicator (✓ for success, ✗ for failure)
- Tool name
- Brief input summary (path, command, query)
- Duration

Click an individual tool call → opens a slide-over panel with full input/output JSON.

## Real-Time Streaming

When a run is `running`, the frontend subscribes to its event stream. The shape:

```ts
type RunEvent =
  | { type: "message_started"; messageId: string }
  | { type: "message_chunk"; messageId: string; delta: string }
  | { type: "message_completed"; messageId: string }
  | { type: "tool_call_started"; toolCallId: string; name: string; inputPreview: string }
  | { type: "tool_call_completed"; toolCallId: string; durationMs: number; outputPreview: string }
  | { type: "tool_call_failed"; toolCallId: string; error: string }
  | { type: "run_completed"; cost: number }
  | { type: "run_failed"; error: string }
```

The reducer:

```
on message_started     → append empty message bubble
on message_chunk       → append delta to the active bubble's content
on message_completed   → finalize the bubble, reveal tool-call collapse
on tool_call_started   → insert a "running" tool-call row
on tool_call_completed → flip the row to success, set duration
on tool_call_failed    → flip the row to failure, show error inline
on run_completed       → flip the run banner to "Completed", show cost
on run_failed          → flip the run banner to "Failed", show error
```

## Cost Computation

Cost is computed per run, attributed to the agent and the issue:

```
cost = (inputTokens × inputRate) + (outputTokens × outputRate) - (cachedTokens × cacheDiscount)
```

Rates depend on the adapter and model. The CostSummary aggregates across:

- A time window (Month to Date, Last 7 Days, etc.)
- An optional agent filter
- An optional project filter

## Run Cancellation

When the user cancels a run:

1. The frontend optimistically flips the run banner to "Cancelling..."
2. The server sends a stop signal to the adapter.
3. The adapter waits for the **current tool call** to finish (it cannot interrupt a tool mid-flight without potentially corrupting state — a `Write` half-applied is worse than letting it complete).
4. After the tool call resolves, the adapter aborts the run.
5. The server emits `run_failed` with reason `"cancelled"`.
6. The frontend updates the banner to "Cancelled."

Total cancellation latency: typically <1s, but bounded by the slowest tool call in flight.

## Run Stats Surfaces

Run-level statistics show up in three places:

1. **Agent detail → Runs tab** — list of recent runs.
2. **Issue detail → Activity tab** — runs scoped to this issue.
3. **Costs page → By agent** — aggregate spend rolled up.

## Run Identifiers

Run IDs use a short suffix for human-friendly display:

- DB id: `run_a1b2c3d4e5f6`
- Display: `#a1b2` (last 4 of the prefix-stripped id)

Two runs cannot share the same short suffix within an agent's history of the last 1000 runs. After that, suffixes can repeat — full IDs are still unique.
