# Autonomous Orchestration

> Research / design note. Status: **proposal**, not yet built. Date: 2026-05-29.

## The idea in one sentence

> A user files **one** issue describing an outcome. An **orchestrator agent** decomposes it into a dependency graph of sub-issues, spawns a **worker subagent per node**, and **the Kanban board is the coordination state machine** — a card reaching `done` is what unblocks and starts the next one. The human stays in the loop at exactly two seams: **approving the plan** and **approving the final merge**.

This is the classic **orchestrator–worker** pattern, but instead of an in-memory task queue the coordination substrate is the *issue board itself*. Every unit of autonomous work is a visible, addressable, audit-logged card.

## Decisions locked (2026-05-29)

| Fork | Decision |
|------|----------|
| Foundation | **Extend Paperclip** — reuse issues/board/agents/ACP, do not greenfield |
| Autonomy | **Gated at key seams** — auto-decompose & execute; human approves the *plan* and the *final merge* |
| Work domain | **Domain-agnostic** — the adapter + skills decide what a worker can do (code, research, writing) |
| Parallelism | **Orchestrator decides** — parallel where the DAG allows, sequential where dependencies force it |

## What already exists (reuse map)

The substrate is ~70% there. Almost nothing new is needed in the data model.

| Capability | Where it lives | Used for |
|-----------|----------------|----------|
| Board states `backlog→todo→in_progress→in_review→done→cancelled` | `IssueStatus` (`paperclip.ts:5`) | The state machine cards flow through |
| Sub-issues via `parentId` | `Issue.parentId` (`paperclip.ts:218`) | The decomposition tree (parent = the original task) |
| **Dependency edges** `blocks` / `blocked_by` | `IssueRelation` (`paperclip.ts:234`), repo `issueRelations.ts`, routes `…/relations` | The **DAG** — orchestrator draws `blocks` edges between sub-issues |
| `blocked` filter | `IssueListFilter.blocked` (`issues.ts`) | Scheduler query: "which cards are ready to run?" |
| Multi-assignee | `Issue.assigneeIds[]` (`paperclip.ts:221`) | One worker (or several) per card |
| `startedAt` / `completedAt` | `Issue` (`paperclip.ts:225`) | Real timing per node; parent stays `in_progress` while children run |
| Real subagent execution | `AcpClientPool.startRun()` (`services/AcpClientPool.ts:51`) | Spawns an actual ACP agent subprocess per worker |
| Session resume | `session/load` path in pool (`:332`) | A worker can resume its prior context across runs |
| Live trace | `Run` + `RunEvent` SSE (`/api/runs/:runId/events`, `paperclip.ts:389`) | Watch each worker's tool calls in real time |
| **Plan blocks** | `MessageBlock {type:"plan", entries: PlanEntry[]}` (`paperclip.ts:180`) | Agents already emit plans — decomposition promotes these into sub-issues |
| **Human-approval gate pattern** | `HireProposal` + approve/reject (`paperclip.ts:340`, routes `1145`/`1178`) | Direct template for `PlanProposal` and `MergeProposal` |
| Audit log | `ActivityEntry` | Every orchestration transition is already logged |
| Delegation rules | agent can create/assign issues to `directReports` (`04-agent-system.md`) | Orchestrator = a manager agent; workers = its reports |

## The gap — what is genuinely new

Only the **control layer** is missing. Nothing in `apps/backend/src/repos/` runs a loop today; runs are triggered per-agent on demand. The new pieces:

1. **`OrchestratorService`** — drives one task end-to-end (decompose → schedule → aggregate).
2. **`Scheduler` loop** — a board-watching tick that finds ready cards (status `todo`, no open `blocked_by`) and starts their worker; enforces concurrency + budget caps.
3. **Decomposition run** — an orchestrator-agent run whose output is a structured plan (sub-issues + edges), not freeform text.
4. **Two approval gates** — `PlanProposal` (before fan-out) and `MergeProposal` (before parent → `done`).
5. **Aggregation / merge step** — when all children resolve, integrate and surface the result.
6. **Failure policy** — a `failed` worker triggers retry → replan → escalate-to-human.
7. **Knowledge bridge** — a thin MCP wrapper over a self-hosted **OpenViking** instance, giving every agent shared per-project memory (see *Project knowledge layer* below).

## Architecture: the orchestration loop

```
                    ┌──────── human gate #1: approve plan ────────┐
                    │                                             │
 user files     ┌───▼────────┐    ┌──────────────┐    ┌──────────▼─────┐
 root issue ───►│ DECOMPOSE  │───►│ PlanProposal │───►│  FAN OUT into  │
 (todo)         │ (orch run) │    │  (pending)   │    │  sub-issues +  │
                └────────────┘    └──────────────┘    │  blocks edges  │
                                                       └───────┬────────┘
        ┌──────────────────────────────────────────────────────┘
        ▼
 ┌─────────────┐   scheduler tick: pick cards with no open blocker
 │  SCHEDULE   │◄──────────────────────────────────────────────┐
 │ (ready set) │                                                │
 └──────┬──────┘                                                │
        │ start a worker run per ready card                     │
        ▼                                                       │
 ┌─────────────┐  RunEvent SSE   ┌──────────────┐               │
 │   EXECUTE   │────────────────►│ card: todo → │── done ────────┘
 │ (worker ACP)│                 │ in_progress →│   (unblocks downstream)
 └─────────────┘                 │  in_review   │
        │ failed                 └──────────────┘
        ▼
 ┌─────────────┐
 │  FAILURE    │ retry → replan → escalate (assign to human-board)
 └─────────────┘
        ┌──────────── all children done/in_review ────────────┐
        ▼                                                      │
 ┌─────────────┐    ┌───────────────┐    ┌────────────────────▼┐
 │  AGGREGATE  │───►│ MergeProposal │───►│ parent → done        │
 │ (orch run)  │    │  (pending)    │    │ (human gate #2)      │
 └─────────────┘    └───────────────┘    └──────────────────────┘
```

### Roles

- **Orchestrator agent** — a manager-tier agent (think Atlas/CTO). Two responsibilities: *decompose* (produce the plan) and *aggregate* (integrate children, judge done-ness). It does not do leaf work.
- **Worker subagent** — a report of the orchestrator, one ACP session per sub-issue. Domain-agnostic: its adapter + skills decide whether it writes code, researches, or drafts. It owns exactly one card.

### The board as a state machine

The Scheduler is a small deterministic engine; the *intelligence* lives in the agent runs, the *coordination* lives in board transitions:

| Trigger | Transition | Who |
|---------|-----------|-----|
| Plan approved → sub-issues created | sub-issue `→ todo` | Orchestrator |
| Card `todo` AND all `blocked_by` are `done` | card is **ready**; start worker; `→ in_progress` | Scheduler |
| Worker run `completed` | card `→ in_review` (or `done` if no review configured) | Worker / Scheduler |
| Card `→ done` | re-evaluate downstream cards' ready-state | Scheduler |
| All children resolved | parent `→ in_review`, open `MergeProposal` | Orchestrator |
| Merge approved | parent `→ done` | Human |
| Worker run `failed` | apply failure policy | Scheduler |

The scheduler tick is essentially:
```
readyCards = issues.list({ status:["todo"], parentId: rootId, blocked:false })
for card in readyCards (up to maxConcurrency, within budget):
    POST /api/agents/{workerId}/runs   # reuses existing run start
```
Cheap to implement on top of the existing `IssueListFilter.blocked` query — no new graph traversal code.

### DAG via existing relations

Decomposition output is `{ nodes: SubIssue[], edges: {from, to, type:"blocks"}[] }`. Fan-out:
1. Create each node as a child issue (`parentId = root`, status `todo`, assignee = chosen worker).
2. For each edge, `POST /api/issues/:id/relations` with `blocks`.
3. The DAG is now *in the board*. No separate graph store. Parallelism is implicit: independent nodes have no incoming `blocked_by`, so the scheduler starts them together.

### Concurrency, budget, failure

- **Concurrency** — `maxConcurrentWorkers` per task (default e.g. 4). Scheduler never exceeds it; extra ready cards wait in `todo`.
- **Budget** — reuse the per-agent budget envelope (`04-agent-system.md` §6). Orchestrator gets a task-level cap; exceeding it opens an approval rather than silently stopping.
- **Failure policy** — `failed` worker: (1) retry once (resume session via `session/load`); (2) if still failing, send the failure back to the orchestrator for a localized **replan** of that subtree; (3) if replan fails, assign the card to `BOARD_ASSIGNEE_ID` (`paperclip.ts:208`) — escalate to the human. No silent drops.

## Project knowledge layer — OpenViking (self-hosted)

Decomposed work needs **shared memory**: workers must not re-derive what a sibling already learned, and the orchestrator's plan + decisions should persist across runs. We use a **self-hosted [OpenViking](https://openviking.ai)** instance as the *general knowledge store, scoped per project*.

**What it is.** OpenViking (open-source, by Volcengine) is a "context file system for AI agents" — a hierarchical `viking://` virtual filesystem over memory, resources, and skills, with **tiered loading** (L0 hot / L1 warm / L2 cold — load only what's needed, ~70% token savings) and **self-evolution** (it compresses past conversations into long-term memory, so the project gets smarter with use). Runs as an HTTP service on `localhost:1933`; exposes a REST API, a Python SDK (`pip install openviking`), and the `ov` CLI. Deployed via the repo's `docker-compose.yml`.

**Why it fits.** ACP doesn't surface tokens (`11-roadmap.md` Q1), so context discipline is how we control cost — exactly what tiered loading buys. And the `viking://` namespaces map onto our domain almost 1:1:

| `viking://` path | Paperclip meaning |
|------------------|-------------------|
| `viking://resources/<projectSlug>/…` | Project knowledge: specs, repo facts, prior decisions, aggregated learnings |
| `viking://agent/<agentId>/…` | A worker's own skills + task memories (persist across its runs) |
| `viking://user/…` | The human board's preferences (links to the `[[memory]]` convention) |

**Per-project scoping.** Each Paperclip `Project` (or `Company`) owns a `viking://resources/<slug>/` prefix. "General knowledge per project" = every agent on that project reads/writes under that prefix and nothing else — natural tenant isolation.

**How agents reach it.** OpenViking ships REST + SDK but **no native MCP server**, while Paperclip already attaches MCP servers per-agent (`McpServerRef` `paperclip.ts:119`, `services/platform-mcp/server.ts`, routes `…/mcp-servers`). So the integration is a **thin MCP bridge** wrapping the OpenViking REST API, auto-attached to every orchestrator + worker, pre-scoped to the project prefix. Tools: `kb.search`, `kb.read(uri)`, `kb.write(uri, content)`. No change to the ACP pool — it already merges `McpServerRef` rows into `session/new`.

**Where it plugs into the loop.**
- **Decompose** — orchestrator reads `viking://resources/<slug>/` for project context before planning; writes the approved plan + acceptance criteria back as durable resources.
- **Execute** — each worker's run starts with a scoped `kb.search` (L0/L1) instead of re-reading the whole repo; writes findings/decisions on completion. Sibling workers see each other's results through the store, not through brittle prompt-passing.
- **Aggregate** — orchestrator pulls the children's written outputs from the store to synthesize the merge summary; self-evolution compresses the whole job into project long-term memory for the *next* task.

**Open question added:** OpenViking's self-evolving compression is lossy by design — for an audit-grade system we keep the immutable `ToolCall`/`Message`/`ActivityEntry` trail as source-of-truth and treat OpenViking as a *derived, optimized* recall layer, not the system of record.

## New protocol additions (minimal)

Stay inside `packages/protocol/src/paperclip.ts`. Two new structs, mirroring `HireProposal`:

```ts
// The plan an orchestrator proposes before fan-out. Human approves/rejects.
PlanProposal = {
  id, companyId, rootIssueId, orchestratorAgentId,
  status: "pending" | "approved" | "rejected",
  nodes: { title, description, suggestedAssigneeId, estimate }[],
  edges: { fromIndex, toIndex }[],   // "from blocks to"
  createdAt
}

// Final integration summary the orchestrator produces before parent → done.
MergeProposal = {
  id, companyId, rootIssueId, summary, childIssueIds: string[],
  status: "pending" | "approved" | "rejected", createdAt
}
```

Optionally a lightweight `Orchestration` row tying a root issue to its config (`maxConcurrentWorkers`, `budgetCap`, `requireReview`) — or just store these as issue `labels` to avoid a migration in v1.

## Human-gated seams (the two clicks)

Both live in the existing **Inbox** (`/inbox`, currently a placeholder — good first home) and reuse the `HireProposal` approve/reject UX:

1. **Plan gate** — after decomposition, the proposed DAG is rendered (a preview of the cards that *will* be created). Approve → fan-out. Reject (with a note) → orchestrator re-decomposes.
2. **Merge gate** — after aggregation, the integration summary + links to all child results. Approve → parent `done`. Reject → reopen specific children.

Everything between the two gates runs autonomously and is fully observable on the board + run traces.

## Observability / UX

No new surfaces needed for v1 — the board *is* the dashboard:
- **Board view** (`IssueBoardView.tsx`) filtered to `parentId = root` shows the whole job as columns; cards animate across as workers progress.
- **Live run card** + SSE already stream each worker's tool calls.
- A small addition: render `blocked_by` edges on the board (arrows / a "blocked by AIR-N" chip) so the dependency structure is legible.
- Parent issue's detail page becomes the **mission control**: children list, progress (n/m done), the pending gate, aggregate cost.

## Open questions / risks

1. **Decomposition quality** — bad plans cascade. Mitigations: the plan gate (human catches it), a depth cap (no infinite re-decomposition), and a node-count ceiling.
2. **Done-ness for non-code work** — code can run tests; research/writing can't. Need an explicit acceptance criterion per card (orchestrator writes it into the description; the `in_review` step checks against it). The domain-agnostic choice makes this the central hard problem.
3. **Shared-state collisions** — parallel code workers editing the same files. Either (a) ACP worktree isolation per worker, or (b) the orchestrator partitions files across nodes so the DAG has no write-write conflicts. Lean on (b) + dependency edges where overlap is unavoidable.
4. **Cost blow-up** — N parallel agents multiply spend. The budget cap + concurrency limit + plan gate are the three brakes.
5. **Scheduler liveness** — a tick loop vs event-driven (react to `run_completed` + status-change). Event-driven is cleaner given SSE already exists; a slow safety tick (e.g. 30s) catches anything missed.
6. **ACP tokens** — costs are still not surfaced by ACP (`11-roadmap.md` open Q1); task-level budgets will be approximate until an instrumented adapter lands.

## Phased build plan

- **Phase A — Scheduler core.** `Scheduler` that, given a manually-created parent + child issues + `blocks` edges, auto-starts ready workers and advances cards on `run_completed`. Proves the board-as-state-machine with **zero new schema**. Demo: hand-build a 3-node DAG, watch it execute.
- **Phase A.5 — Knowledge bridge.** Stand up self-hosted OpenViking (`docker-compose`, `:1933`); write the MCP wrapper (`kb.search`/`read`/`write`) scoped per project; auto-attach to agents via the existing `McpServerRef` path. Can land alongside Phase A — workers gain shared memory before decomposition exists.
- **Phase B — Decomposition.** Orchestrator run that emits a structured plan; `PlanProposal` + inbox approval; fan-out into sub-issues + edges. Now one issue → many. Orchestrator reads/writes project context via the knowledge bridge.
- **Phase C — Aggregation + merge gate.** Orchestrator integrates children; `MergeProposal`; parent → done. Full loop closed.
- **Phase D — Robustness.** Failure policy (retry/replan/escalate), concurrency + budget caps, worktree isolation, DAG edges on the board.
- **Phase E — Polish.** Acceptance-criteria-driven review, replan-subtree UX, cost roll-up per task.

Phase A is the keystone and is small — it's mostly a query (`blocked:false`) + a loop + the existing run-start endpoint.

## Where to plug in

- Start in `apps/backend/src/services/` with `Scheduler.ts` + `OrchestratorService.ts`.
- Reuse `AcpClientPool.startRun`, `issueRelations` repo, `issues` repo.
- Mirror `hireProposals.ts` repo + its two routes for the proposal gates.
- Fill the placeholder **Inbox** page for the two human gates.
- Keep all schema in `packages/protocol/src/paperclip.ts`; update `11-roadmap.md` when Phase A lands.
