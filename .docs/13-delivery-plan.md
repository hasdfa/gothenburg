# Delivery Plan — Autonomous Orchestration

> Milestone → task breakdown with verification for the design in [12-autonomous-orchestration.md](./12-autonomous-orchestration.md). Status: **plan**. Date: 2026-05-30.

## How verification works here

Every task has a **Verify** line — a concrete, observable check, one of:

- **Type** — `pnpm exec tsc -p apps/backend/tsconfig.json --noEmit` (and dashboard equivalent) is clean.
- **Unit** — a test under `apps/backend/src/**/*.test.ts` (pattern of `repos/issues.test.ts`), run with the repo test runner.
- **API** — a `curl` against a running backend (`:3001`) returning the expected shape / status.
- **Board** — an observable issue state on the dashboard board (`:5900`) or via `GET /api/issues`.
- **Stream** — an expected `RunEvent` sequence on `GET /api/runs/:runId/events` (SSE).
- **E2E** — a scripted browser run (Playwright) capturing the documented happy path, like the existing `e2e-*.png` set.

A milestone is **done** only when its **Milestone acceptance** demo passes end-to-end, not just its tasks.

Conventions: `M#` milestone, `T#.#` task. Each milestone ends in a runnable demo so progress is always visible on the board itself.

---

## M1 — Scheduler Core (board-as-state-machine)

**Goal:** Given a hand-built parent issue with child issues + `blocks` edges, the system auto-starts ready workers and advances cards to completion. **Zero new schema.** This is the keystone.

| Task | Description | Verify |
|------|-------------|--------|
| T1.1 | `Scheduler.ts` service: `findReady(rootId)` → children with `status:"todo"` and no unresolved `blocked_by` (reuse `IssueListFilter.blocked`) | **Unit**: seed a 3-node DAG (A→B→C); `findReady` returns `[A]` only. After A `done`, returns `[B]`. |
| T1.2 | `start(card)` → calls existing `AcpClientPool.startRun` via `POST /api/agents/:agentId/runs`; flips card `todo → in_progress`, stamps `startedAt` | **API**: start on a ready card returns a `runId`; `GET /api/issues/:id` shows `in_progress` + non-null `startedAt`. |
| T1.3 | React to `run_completed` (subscribe to pool / `RunEvent`): flip card `in_progress → in_review` (or `done` if review off), stamp `completedAt`, re-run `findReady` | **Stream**: on a worker `run_completed`, card advances and `completedAt` is set within one tick. |
| T1.4 | Concurrency cap `maxConcurrentWorkers` (default 4): never exceed N in-flight; extras stay `todo` | **Unit**: 6 ready cards, cap=2 → exactly 2 `in_progress`, 4 `todo`; as one finishes, a third starts. |
| T1.5 | Safety tick (e.g. 30s interval) re-evaluates ready set, in case an event was missed; idempotent (won't double-start a card) | **Unit**: fire two ticks back-to-back on the same ready card → exactly one run started. |
| T1.6 | `GET /api/orchestrations/:rootId` status: counts by status, in-flight runs, ready/blocked | **API**: returns `{todo, inProgress, inReview, done, blocked}` matching the board. |

**Milestone acceptance (demo):** Hand-create parent `AIR-1` with children `AIR-2/3/4` and edges `2 blocks 3`, `2 blocks 4`, each assigned to a worker agent. Start the orchestration. **Observe on the board:** `AIR-2` runs first; on its completion `AIR-3` and `AIR-4` start *in parallel*; all reach `in_review`. Capture as `demo-m1-dag.png`. Backend `tsc` clean.

---

## M2 — Knowledge Bridge (self-hosted OpenViking)

**Goal:** Every agent has shared, per-project memory via a thin MCP wrapper over OpenViking. Can land in parallel with M1.

| Task | Description | Verify |
|------|-------------|--------|
| T2.1 | Stand up OpenViking via its `docker-compose.yml`; reachable on `:1933` | **API**: `curl localhost:1933` health/root returns OK; `ov` CLI lists an empty store. |
| T2.2 | MCP bridge server exposing `kb.search`, `kb.read(uri)`, `kb.write(uri, content)` over the OpenViking REST API | **Unit**: `kb.write("viking://resources/test/x", "hi")` then `kb.read` returns `"hi"`; `kb.search("hi")` finds it. |
| T2.3 | Per-project scoping: bridge pins all ops under `viking://resources/<projectSlug>/`; reject/relocate out-of-prefix paths | **Unit**: a write to another project's prefix is rewritten or rejected; cross-project `kb.search` returns nothing. |
| T2.4 | Auto-attach the bridge as an `McpServerRef` to orchestrator + worker agents (reuse `POST /api/agents/:agentId/mcp-servers`) | **API**: `GET /api/agents/:id/mcp-servers` lists the kb bridge; a started run's `session/new` includes it. |
| T2.5 | Worker run wrapper: scoped `kb.search` injected at run start, `kb.write` of findings at completion | **Stream/Board**: after a worker run, a new `viking://resources/<slug>/…` entry exists (check via `ov` CLI). |

**Milestone acceptance (demo):** Run two workers on the same project sequentially. Worker 1 writes a fact (e.g. "API base URL is X"). Worker 2's run trace shows it retrieved that fact via `kb.search` rather than rederiving it. Capture `demo-m2-shared-memory.png`.

---

## M3 — Decomposition + Plan Gate (one issue → many)

**Goal:** An orchestrator run turns a root issue into a proposed DAG; the human approves it; approval fans out into child issues + `blocks` edges.

| Task | Description | Verify |
|------|-------------|--------|
| T3.1 | `PlanProposal` schema in `paperclip.ts` (nodes + edges + status), mirroring `HireProposal` | **Type**: protocol + backend `tsc` clean; schema round-trips a sample proposal. |
| T3.2 | Decomposition run: orchestrator agent prompted to emit structured plan (JSON via tool/`plan` block); parse into `PlanProposal` (`pending`) | **Unit**: a fixture orchestrator output parses to N nodes + correct edges; malformed output → validation error, not a crash. |
| T3.3 | Routes `GET/POST /api/plan-proposals`, `…/:id/approve`, `…/:id/reject` (mirror hire-proposal routes `1145`/`1178`) | **API**: create → `pending`; approve → `approved`; reject with note → `rejected`. |
| T3.4 | Fan-out on approve: create each node as child issue (`parentId=root`, `todo`, assignee), then `POST …/relations` `blocks` per edge | **Board**: after approve, children exist under the root with the right `blocked_by` edges; `findReady` (M1) returns the roots of the DAG. |
| T3.5 | Reject path: orchestrator re-decomposes using the human's note; depth cap + node-count ceiling prevent runaway | **Unit**: reject triggers exactly one re-decompose; exceeding depth/ceiling stops with an escalation, not a loop. |
| T3.6 | Inbox UI: render proposed DAG as a preview (cards that *will* be created) with Approve/Reject (fill placeholder `/inbox`) | **E2E**: file a root issue → orchestrator proposes → inbox shows the plan → click Approve → board populates. |

**Milestone acceptance (demo):** File one issue ("Build a contact form with validation and tests"). Orchestrator proposes a 3–4 node plan in the inbox. Approve. Watch M1's scheduler execute the generated DAG to `in_review`. Capture `demo-m3-decompose-to-board.png` (proposal) + `demo-m3-executing.png` (board).

---

## M4 — Aggregation + Merge Gate (close the loop)

**Goal:** When all children resolve, the orchestrator integrates results and proposes a merge; human approval moves the parent to `done`.

| Task | Description | Verify |
|------|-------------|--------|
| T4.1 | Detect "all children resolved" (`done`/`in_review`) → move parent `in_progress → in_review`, trigger aggregation run | **Unit**: with all children `done`, parent flips to `in_review` exactly once. |
| T4.2 | Aggregation run: orchestrator pulls children outputs (via M2 `kb.search` + child messages) → integration summary | **Stream**: aggregation run reads child results; produces a non-empty summary referencing each child. |
| T4.3 | `MergeProposal` schema + routes (`pending`/`approve`/`reject`); approve → parent `done` (+`completedAt`); reject → reopen named children to `todo` | **API**: approve sets parent `done`; reject moves the listed children back to `todo` and re-arms the scheduler. |
| T4.4 | Inbox merge card: summary + links to child results + Approve/Reject | **E2E**: merge proposal appears; Approve → parent `done` on the board. |

**Milestone acceptance (demo):** Continue the M3 demo to completion: all children `done` → merge proposal in inbox with a summary → Approve → root issue `done`. The full **file-one-issue → autonomous-DAG → single-click-twice → done** loop works. Capture `demo-m4-full-loop.gif` (board start → finish).

---

## M5 — Robustness

**Goal:** The loop survives failure, respects budget, and avoids parallel-write collisions.

| Task | Description | Verify |
|------|-------------|--------|
| T5.1 | Failure policy: `run_failed` → retry once via `session/load`; still failing → orchestrator replans that subtree; replan fails → assign card to `BOARD_ASSIGNEE_ID` | **Unit**: inject a failing worker → exactly one retry, then one replan, then escalation; card ends assigned to `human-board`. |
| T5.2 | Task-level budget cap: projected over-cap opens an approval instead of silently stopping | **Unit**: set a low cap → scheduler pauses new starts and emits a pending approval at the boundary. |
| T5.3 | Parallel-write safety: orchestrator partitions files across nodes; where overlap is unavoidable, add `blocks` edges (no concurrent write-write) | **Unit/Board**: a plan touching the same file produces a `blocks` edge so the two never run concurrently. |
| T5.4 | (If code domain) worker worktree isolation per run | **API**: two concurrent code workers operate in separate worktrees; no cross-contamination of changes. |
| T5.5 | DAG edges rendered on the board (arrows / "blocked by AIR-N" chip) | **E2E**: board screenshot shows dependency edges/chips matching the relations. |

**Milestone acceptance (demo):** Run a DAG where one worker deterministically fails. Observe retry → replan → (if needed) escalation to the human board, with the rest of the DAG unaffected. Capture `demo-m5-failure-recovery.png`. Trigger the budget cap and confirm a pending approval rather than a silent halt.

---

## M6 — Polish (optional / Phase E)

**Goal:** Higher-quality done-ness and operator ergonomics.

| Task | Description | Verify |
|------|-------------|--------|
| T6.1 | Acceptance-criteria-driven review: orchestrator writes criteria per card; the `in_review` step checks output against them before `done` | **Unit**: a card whose output misses a criterion stays `in_review` (or reopens), doesn't auto-advance. |
| T6.2 | Replan-subtree UX from a card's detail panel (human-initiated) | **E2E**: click "replan" on a card → new proposal scoped to that subtree only. |
| T6.3 | Cost roll-up per task on the parent issue (best-effort given ACP token gap) | **API**: `GET /api/orchestrations/:rootId` includes aggregate run counts + cost estimate. |

**Milestone acceptance (demo):** A card with an unmet acceptance criterion is held at `in_review` and surfaced to the human; the parent shows an aggregate cost/run roll-up. Capture `demo-m6-acceptance-gate.png`.

---

## Cross-cutting "definition of done" (applies to every task)

1. Backend **and** dashboard `tsc --noEmit` clean.
2. No new lint errors (`pnpm lint`).
3. New backend logic has at least one `*.test.ts` (follow `repos/issues.test.ts`).
4. All new schema lives in `packages/protocol/src/paperclip.ts`.
5. `11-roadmap.md` updated with a dated note when a milestone lands.

## Dependency order

```
M1 (scheduler) ─┬─► M3 (decompose) ─► M4 (aggregate) ─► M5 (robustness) ─► M6 (polish)
M2 (knowledge) ─┘   (M2 strengthens M3/M4 but is not a hard blocker for M1)
```

M1 and M2 can run in parallel. M3 needs M1. M4 needs M3. M5/M6 harden the closed loop.
