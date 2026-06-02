# Roadmap

This document is honest about what's built, what's mocked, and what remains. It is the answer to "where do I plug in?" for any new contributor.

## Status Legend

- ✅ **Built** — works end-to-end, real data
- 🟡 **Mocked** — UI exists, backend / live data does not
- ⬜ **Planned** — not started

## Phase 1: Foundation

| Item | Status | Notes |
|------|--------|-------|
| Monorepo (pnpm + Nx) | ✅ | `apps/`, `packages/protocol/` |
| Shared schemas | ✅ | Effect Schema in `packages/protocol/src/paperclip.ts` |
| Backend HTTP server | ✅ | Plain Node http + small router on port 3001 |
| Dashboard scaffold | ✅ | Next.js 15 + Radix UI on port 5900 |
| SQLite persistence | ✅ | better-sqlite3, schema in `apps/backend/src/db/schema.ts` |

## Phase 2: Frontend Surfaces

| Surface | Status | Notes |
|---------|--------|-------|
| Sidebar | ✅ | Live agents, projects, configurations, all wired to backend |
| Dashboard | ✅ | Live agent cards, real run activity chart, recent activity |
| Issues list | ✅ | List + Board toggle, search, create-issue dialog |
| Issue detail | ✅ | Chat, Run/Cancel, properties, live SSE streaming |
| Agents grid | ✅ | Hire-employee dialog with config picker |
| Agent detail | ✅ | Tabs: Dashboard, Instructions, MCP Servers, Configuration, Runs |
| Agent configurations | ✅ | List + create-from-registry dialog |
| Org chart | ✅ | Hierarchy tree, status badges |
| Costs | ✅ | Run/tool-call counts; honest "tokens not exposed by ACP" callout |
| Goals | ✅ | Card list |
| Routines | 🟡 | Page exists but content is placeholder |
| Inbox | 🟡 | Page exists but content is placeholder |
| Activity | 🟡 | Page exists but content is placeholder |
| Settings | 🟡 | Page exists but content is placeholder |
| Skills library | 🟡 | Page exists but content is placeholder |
| Onboarding wizard | ⬜ | Spec'd, not implemented |
| Run detail | ⬜ | Spec'd, not implemented |

## Phase 3: Backend ✅

The backend is implemented and serves the entire dashboard.

| Module | Status | Notes |
|--------|--------|-------|
| Routes scaffolding | ✅ | `apps/backend/src/handlers/index.ts` registers every paperclip route |
| Persistence | ✅ | SQLite via better-sqlite3, repos under `apps/backend/src/repos/` |
| Validation | ✅ | Light per-handler (presence checks + ACP registry validation on configs) |
| Activity feed | ✅ | Append-only entries written when runs start |
| Daily run stats | ✅ | `/api/runs/stats/daily?days=N` aggregates by date |
| SSE streaming | ✅ | `/api/runs/:runId/events` replays persisted events then tails live ones |
| Authentication | ⬜ | No auth in MVP — single-instance localhost only |
| Cost computation | ⬜ | ACP doesn't surface tokens; awaits instrumented adapter |

## Phase 4: ACP Adapter ✅

ACP integration is live; the dashboard can spawn real agents.

| Item | Status | Notes |
|------|--------|-------|
| Registry fetch + cache | ✅ | `services/AcpRegistry.ts` with 1h memory TTL + on-disk fallback |
| Subprocess pool | ✅ | `services/AcpClientPool.ts` spawns `npx @agentclientprotocol/...` |
| JSON-RPC bridge | ✅ | `initialize` → `session/new` → `session/prompt` → updates |
| `session/update` ingestion | ✅ | Persists messages and tool calls; emits `RunEvent` to subscribers |
| MCP server attachment | ✅ | Per-employee `McpServerRef` rows merged into `session/new` |
| Tool scope enforcement | ⬜ | ACP doesn't pass tool calls through us; defer to v2 |
| Permission prompts | ✅ | Auto-approved in MVP; human-in-the-loop is on the roadmap |
| Binary distributions | ⬜ | npx only — binary downloads deferred |

## Phase 5: Live UX ✅

| Feature | Status | Notes |
|---------|--------|-------|
| Live agent activity (real) | ✅ | Dashboard's running-agent card pulls real messages |
| Live status dot updates | ✅ | Sidebar reacts to agent state via polled hooks |
| Reply box (real) | ✅ | POSTs to `/api/issues/:id/messages` |
| Run start | ✅ | Issue detail "▶ Run agent" button |
| Run cancellation | ✅ | "Cancel run" button, sends `session/cancel` then SIGTERM |
| Approval inbox | ⬜ | Pause-and-approve flow planned |

## Phase 8: Autonomous Orchestration

See [12-autonomous-orchestration.md](./12-autonomous-orchestration.md) (design) and [13-delivery-plan.md](./13-delivery-plan.md) (milestones).

| Milestone | Status | Notes |
|-----------|--------|-------|
| M1 — Scheduler core | ✅ | **2026-05-30:** backend engine landed. `services/Scheduler.ts` finds ready (todo + unblocked) children, starts a worker per card up to a concurrency cap, and re-ticks on `pool.onSettled` so dependents auto-start; completed cards auto-advance `in_review → done` (no review gate yet). Routes `POST/GET /api/orchestrations`. Verified by `Scheduler.test.ts` (4 tests) + live endpoint smoke + **a full live run through the real ACP pool**: a diamond DAG `A → (B∥C) → D` executed end-to-end (real subprocess + JSON-RPC handshake + scheduler cascade), B and C ran in parallel, D joined after both. **Also verified with real LLM workers:** the local **Codex CLI via `@zed-industries/codex-acp`** executed `A → (B∥C)` end-to-end — real model calls (~16s for A), B and C in parallel, all `stop_reason: end_turn`, and the agents wrote real files (`A.txt`/`B.txt`/`C.txt`) into the run workspace. Fixed a real adapter bug along the way: `AcpClientPool` auto-approve hardcoded `optionId:"allow"`, which codex-acp treats as a denial (→ cancelled tool calls); now it echoes back an agent-offered allow option. |
| M2 — Knowledge bridge (OpenViking) | ✅ | **2026-05-30:** complete against a **real self-hosted OpenViking** (v0.3.22) with **Voyage embeddings** (`voyage-3.5`). Bridge fixes for the real contract: data calls send `X-OpenViking-Account`/`X-OpenViking-User`; write modes are create/replace/append (bridge does create-or-replace). Verified end-to-end — direct MCP round-trip (semantic find via Voyage matched a paraphrased query) and a **real two-Codex shared-memory run** (Writer kb_write → Reader kb_search retrieved "port 8042, region eu-west"). `main.ts` best-effort loads repo-root `.env`, so setting `PAPERCLIP_VIKING_BASE_URL`/`_API_KEY` there auto-enables the bridge in dev. ov.conf (with the Voyage key) lives at `~/.openviking/ov.conf`, outside the repo.
**Earlier note:** the prebuilt image needs an embedding backend at init — solved here with Voyage; local llama-cpp isn't bundled. | `services/viking-mcp/server.ts` exposes `kb_write`/`kb_read`/`kb_search` over OpenViking's real REST contract (`/api/v1/content/{write,read}`, `/api/v1/search/{find,grep}`, `X-API-Key`), pinned per-project under `viking://resources/<companyId>/`. Auto-attached to every agent run via `vikingMcpEntry` in `AcpClientPool` when `PAPERCLIP_VIKING_BASE_URL` is set (opt-in). Verified by a direct MCP stdio round-trip (write→read→search, out-of-scope writes rejected, cross-project search empty) **and a real two-Codex shared-memory run** (Writer kb_write → Reader kb_search retrieves the fact). Verified against a faithful in-memory mock implementing OpenViking's exact contract — the real `ghcr.io/volcengine/openviking` image runs but its init needs an embedding backend (no bundled llama-cpp; no API key/Ollama here); pointing at a live instance is a `PAPERCLIP_VIKING_BASE_URL` swap. **Remaining:** run against a real OpenViking once an embedding backend is provisioned; optional run-wrapper that auto-injects kb_search at start / kb_write at finish. |
| M3 — Decomposition + plan gate | ✅ | **2026-05-30:** complete (incl. polish — inbox UI + re-decompose-on-reject). `PlanProposal` schema/repo/table/mapper; `propose_plan` MCP tool; `POST /api/orchestrations/:root/plan` runs an orchestrator under DECOMPOSE_PROMPT; `GET/POST /api/plan-proposals` + approve/reject. Approve fans out **through the repos directly** (no create-time auto-run) into child issues + `blocks` edges, then `scheduler.start`. Verified: planProposals repo test, live deterministic fan-out smoke (propose→validate 400→approve→reject), and a **full real-Codex E2E** — Atlas decomposed "set up a project skeleton" into README → (app.js ∥ test.js), human-approved, workers executed the DAG in parallel and wrote the real files. **Remaining:** T3.5 re-decompose-on-reject loop (node-count ceiling is in; auto-redecompose not), T3.6 inbox approval UI. |
| M4 — Aggregation + merge gate | ✅ | **2026-05-30:** complete (spine + T4.4). Spine: When all of a parent's children resolve, control returns to the parent (Scheduler.propagateCompletion, bubbling up the ancestor chain): parents with the `auto-merge` label auto-complete; otherwise the parent goes `in_review` with a pending `MergeProposal` (the human gate). `MergeProposal` schema/repo/table/mapper; routes `GET/POST /api/merge-proposals` + approve (parent → done, propagate up) / reject (reopen named children → todo, re-arm scheduler). Verified: 4 new Scheduler unit tests (auto/notify/partial/nesting, 14/14 suite) + a full API smoke (gate → reject→reopen→re-run → approve → root done). **T4.4 done:** `propose_merge` MCP tool + `POST /api/merge-proposals` + an orchestrator aggregation run (AGGREGATE_PROMPT) that the scheduler launches when a notify-mode gate opens (falls back to the compiled summary if the parent has no orchestrator); inbox MergeProposal card (summary + Approve & Close / Reject). **Verified with a full real-Codex loop:** one issue → decompose → approve → parallel execute → orchestrator wrote an LLM integration summary via propose_merge → approve → root done. |
| M5 — Robustness | ✅ | **2026-05-31:** complete. Failure policy + isolation: **T5.1:** on a failed worker run the Scheduler retries the card (re-queue `todo`, clear the agent error) up to `maxRetries` (default 1), then escalates — reassigns to `human-board` and leaves it as an unsatisfied blocker; both transitions are logged to the activity feed. Verified by 2 unit tests + a live run (always-failing stub → retry → escalate, 2 failed runs). **T5.4:** opt-in per-run worktree isolation via `PAPERCLIP_ISOLATE_RUNS=1` (default off keeps the shared company workspace so workers collaborate via files; isolate to avoid parallel-write collisions, sharing via the kb bridge). **T5.2:** cumulative per-orchestration run cap (`PAPERCLIP_MAX_RUNS`, default 200) — on reaching it the scheduler halts new starts and logs a one-time escalation (unit-tested). **T5.5:** `GET /api/relations` + live "⛓ blocked by X" chips on board cards (only shown while the blocker is open), so the DAG is legible. 17/17 backend tests, 2× tsc clean. **Intentionally deferred:** autonomous orchestrator replan-subtree between retry and escalate — the retry→escalate policy plus the human reject→re-decompose path (M3) cover recovery for now; mid-failure LLM replan is a v2 enhancement. M5 ✅. |

| M6 — Polish | ✅ | **2026-05-31:** **T6.3** effort/cost roll-up — orchestration status returns `effort {runs, toolCalls, durationMs, cost}` across root+children; a mission-control card on the issue detail shows progress + effort. **T6.2** replan affordance — Replan / Run-ready buttons on that card (Replan triggers a decompose run via `POST /api/orchestrations/:id/plan`). **T6.1 (light)** acceptance criteria — optional `acceptanceCriteria` per `PlanNode`, carried into the child issue's description and shown in the inbox plan card; the orchestrator is prompted to author one per sub-task. Verified: 17/17 tests, 2× tsc clean, live effort roll-up (`runs:4, toolCalls:0, durationMs:5067`) + panel screenshot. **Deferred to v2:** LLM auto-judge of acceptance criteria at the in_review step (currently the human checks at the merge gate). |
| Browser actuator (per-agent) | ✅ | **2026-06-02:** verified end-to-end through the platform via Steel. A re-runnable from-scratch harness (`scripts/harness/run.sh`) resets all state, seeds one Codex agent + a real browser task, and the **agent drives its browser via the Steel cloud tier** (which provides egress + CAPTCHA autosolve) to open a live site and write the extracted heading to `result.txt` — checked against a desired output. Two clean from-scratch runs PASS. (This sandbox blocks direct browser egress, so the **Steel tier is what makes live browsing work here**; the local-Chrome tier is for normal-network hosts.) Original build: — the universal actuator for UI-only steps (mint a Shopify Admin token, ad-manager setup, supplier portals). `services/browser-mcp/server.ts` (Playwright) exposes `browser_navigate/read/click/type/screenshot/wait`; **Tier 1** = local full Chrome via `launchPersistentContext` with a per-`<company>/<agent>` profile dir (persistent logins); **Tier 2** = Steel.dev cloud browser over CDP (CAPTCHA autosolve) when local fails or `STEEL_MODE=force`. Opt-in via `PAPERCLIP_BROWSER_ENABLED=1`; attached per agent by `browserMcpEntry`. Mechanically proven (Chrome launched, navigated, read, screenshotted, profile persisted). **Blocked here only by the sandbox having no outbound network** (raw curl also fails) → live real-site browsing needs a normal-network host or the Steel cloud tier (key from the user). **Remaining:** exercise Steel + a real Shopify token-mint run; per-action (not just per-session) Steel escalation. |
| Autonomy hardening | ✅ | **2026-05-31:** (feedback round) **CEO recovery** — a failed card is retried, then handed to the orchestrator/CEO to fix/replan (`onRecover` hook + RECOVER_PROMPT, bounded by `maxRecoveries`) before any human escalation (unit-tested). **Autonomy in Settings** — company-default mode (`company_settings` table + `/api/company/settings` + a Settings page dial); per-issue label overrides it. **Opt-in virtual file locks** — cooperative advisory locks (`acquire_file_lock`/`release_file_lock` MCP tools + `/api/locks/*`, auto-reclaim when a holder finishes) for the rare tasks with unavoidable shared writes; off by default. |
| Autonomy modes | ✅ | **2026-05-31:** tunable human-in-the-loop via labels — default **full-gated** (approve plan + merge), `auto-merge` (approve plan only), **`autopilot`** (zero touches: plan auto-approves + auto-merge). Verified with a **real-Codex zero-touch run** — kickoff → done in ~78s, 0 approvals, plan `decidedBy: system`, 21 tool calls, real files. See [14-product-and-autonomy.md](./14-product-and-autonomy.md) for the product thesis + honest autonomy assessment (~L4/5). |

## Phase 9: Product flow — goal → intake → plan → autonomous execution → delivery

Target: user gives a goal → agent researches what it needs (minimal) from the human vs. what it does itself → plan + approval (incl. expected deliverables) → executes ~autonomously, escalating only important questions → delivers at the end.

| Piece | Status | Notes |
|-------|--------|-------|
| Intake → requirements as HUMAN tasks on the board (Kanban-native) | ✅ | **2026-06-02:** the orchestrator does intake, then models anything it needs from the human as its OWN sub-task assigned to `human-board`, with `blocks` edges to the agent tasks that depend on it — **no separate ask-human tool or field**. Fan-out assigns `human-board` nodes to the human; the scheduler skips auto-running them and gates dependents; the human works the card from the board (comment + mark done) and dependents unblock (safety-tick). Mid-run, agents request things the same way via `create_subissue` assigned to `human-board`. `deliverables` stays a plan field for the final handoff. Verified on "launch a Shopify store": plan had a "Provide Shopify Access" HUMAN card blocking the catalog/storefront agent tasks, while "Validate Niche" started immediately. (Supersedes the earlier `requiredFromUser` field as the mechanism.) |
| Final delivery packaging (hand over the expected deliverables) | ⬜ | Collect the planned deliverables at completion and deliver as one package. |
| Collect required inputs at approval | ⬜ | Form on the plan card to supply the requiredFromUser items (stored as secrets/kb) before execution. |

## Phase 6: Polish & Power Users

| Feature | Status | Notes |
|---------|--------|-------|
| Keyboard shortcuts | ⬜ | `c` for new issue, `g i` for issues list, etc. |
| Issue board view | 🟡 | Toggle exists, real board with drag-and-drop pending |
| Issue filtering | ⬜ | Status / priority / assignee filters |
| Saved views | ⬜ | "My open issues", etc. |
| Org chart drag-to-reparent | ⬜ | v2 feature |
| Webhooks | ⬜ | Outbound notifications |
| Light mode | ⬜ | Currently dark only |

## Phase 7: Multi-Tenant

Currently single-company. Phase 7 makes it shareable.

| Feature | Status | Notes |
|---------|--------|-------|
| Multiple companies per user | ⬜ | Company switcher in sidebar header |
| User accounts | ⬜ | Email/password or SSO |
| Sharing companies | ⬜ | Invite team members |
| Permissions model | ⬜ | Owner / member / viewer roles |
| Audit log retention | ⬜ | Long-term storage and search |

## Open Questions

1. **Tokens & cost** — none of the major ACP agents surface tokens through the protocol today. We may need a wrapper agent that re-exports usage as part of `session/update`, or wait for an ACP extension RFC.
2. **Persistence growth** — SQLite is fine for MVP; multi-tenant or long retention will push us to Postgres.
3. **Streaming transport** — SSE works for one-way; if we want user-side interrupts mid-tool-call, we'll need WebSocket or an ACP `session/interrupt` extension.
4. **Approvals UX** — auto-approving every permission prompt is unsafe in production. The Inbox page is the right home for these but the flow is unimplemented.
5. **Cross-company collaboration** — out of scope for v1, but the protocol shouldn't paint us into a corner.
6. **Binary distributions** — npx is fine for dev but slow on first use. v2 should support binary downloads with verification.

## Where to Plug In

- **Easiest** — fill in a 🟡 page (Inbox, Activity, Settings, Skills, Routines). Backend endpoints exist or are trivial to add.
- **High-impact** — implement the approval inbox: when ACP sends `session/request_permission`, persist it as a pending approval and gate `sendResponse` on user click.
- **Most fun** — add a wrapper adapter that injects token-counting MCP middleware so the costs page can show real dollar figures.

In all cases:

- Read `01-vision.md` first.
- Stay inside the schemas in `packages/protocol/src/paperclip.ts`.
- Update this roadmap when you land work, with a date and a brief note.
