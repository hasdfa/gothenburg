# Product Thesis & Autonomy Assessment

> Written after end-to-end verification of M1–M6 with real Codex agents. Date: 2026-05-31.

## The one-liner

> File one issue. An orchestrator agent decomposes it into a dependency DAG of sub-tasks, worker subagents execute them in parallel on a Kanban board (sharing memory), failures retry or escalate, the orchestrator aggregates the results, and — depending on the trust level you set — you approve at two seams or it runs fully hands-off.

It is a **company of AI agents you operate like a board**, not a chatbot you prompt.

## Why it's product-wise better

### vs. a single chat agent (Claude / ChatGPT / one Codex session)
- **Work is durable and addressable.** Every unit is an Issue with status, assignee, history, and an audit trail — not a scrollback that degrades as context grows.
- **Parallelism.** Independent sub-tasks run concurrently in *separate* agent contexts; a single chat is strictly serial and shares one context window.
- **The board is the shared state**, not the transcript. You can leave, come back, and see exactly where things are.

### vs. code-defined agent frameworks (LangGraph / CrewAI / AutoGen)
- **The graph is authored by the agent at runtime**, not hand-coded by a developer. The orchestrator decides the decomposition and dependencies per task; the platform just executes the DAG.
- **The substrate is a real work-management board** (issues, statuses, `blocks` edges) — human-legible and auditable — rather than an opaque in-memory graph.
- **Human gates are first-class** at the right seams, not bolted on.

### vs. opaque autonomous coders (Devin-style)
- **A team with structure, not a black box.** Work is a visible DAG on a Kanban board with live tool-call traces, an effort roll-up, and dependency edges — you can watch and intervene.
- **Tunable autonomy** (see below) instead of all-or-nothing.
- **Domain-agnostic.** Workers are decided by adapter + skills; it's not hard-wired to coding.

### The differentiators that compound
1. **The Kanban board *is* the coordination substrate** — a card reaching `done` is what unblocks the next. Coordination is legible, not hidden in a queue.
2. **Dynamic LLM decomposition → real dependency DAG**, executed with true parallelism gated by `blocks` edges.
3. **Tunable human-in-the-loop**: full-gated → auto-merge → autopilot, per task via a label.
4. **ACP-native**: any agent that speaks the Agent Client Protocol (Codex, Claude Code, Gemini, …) is a worker; mix and match per role.
5. **Shared per-project memory** (self-hosted OpenViking): one worker's findings are retrievable by the next via semantic search — not re-derived.
6. **Robustness as a feature**: retry → escalate-to-human, per-orchestration run budget, opt-in worktree isolation.
7. **Observability**: live SSE run traces, tool-call counts, agent-time, and a mission-control card per task.

## Autonomy assessment (honest, measured)

Autonomy is **a dial** — set as the company default on the **Settings** page (`/api/company/settings`) and overridable per-task by an issue label:

| Mode | Per-issue label | Human touches *after kickoff* | Use when |
|------|-------|-------------------------------|----------|
| **Full-gated** (default) | — | **2** — approve plan, approve merge | High-stakes / unfamiliar work |
| **Auto-merge** | `auto-merge` | **1** — approve plan | Plan needs a look; results trusted |
| **Autopilot** | `autopilot` | **0** | Routine / low-risk / trusted loops |

A per-issue label always wins over the company default, so a mostly-gated company can let one routine pipeline run on autopilot (and vice-versa).

### Measured (real Codex, this verification)
- **Autopilot run** — kickoff → done in **~78s, 0 approvals**: plan auto-approved (`decidedBy: system`), 3 sub-tasks fanned out and executed in parallel, **21 real tool calls**, root auto-merged, real files produced. No human in the loop after handing over the objective.
- **Gated run** (M3/M4 verification) — same pipeline with exactly **2** clicks (plan, merge).
- **Failure recovery** (M5 + showcase) — a worker failed, the scheduler retried, then (past the ceiling) escalated to the human board, all without stopping the rest of the DAG.

### What runs autonomously
Decomposition (LLM), worker assignment, scheduling, parallelization gated by the DAG, execution (real agents, real tool calls), shared-memory read/write, failure **retry**, aggregation (LLM summary), and completion.

### What still needs a human (by design or as a current limit)
- **Kickoff** — someone hands over the objective. Inherent: the system doesn't invent its own goals.
- **The two gates** — in gated mode, plan + merge approval. This is a *safety choice*, removable via autopilot.
- **Genuinely-stuck work** — a failed card is first **retried**, then handed to the **orchestrator/CEO agent to recover** (fix it, or `propose_plan` to break it down, or comment), and only escalated to a human if that also fails. So the human sees a card *only after* automated retry **and** an autonomous recovery attempt both fail — bounded, never an infinite loop.
- **Acceptance judgement** — criteria are authored per sub-task and shown, but a human verifies them at the merge gate (no LLM auto-judge yet).

### Where it sits on an autonomy scale
Roughly **Level 4 of 5** (high autonomy within a bounded domain, with optional oversight): it can take a task from one issue to done with **zero intervention**, **self-heals failures** (retry → CEO recovery/replan) before asking for help, and escalates only what it genuinely can't handle. It is **not** Level 5 — it needs the objective handed to it, its recovery is bounded (not unlimited self-repair), and (wisely) keeps humans at the plan/merge seams for consequential work.

## Honest limits / risks
- **Plan quality is the ceiling.** A bad decomposition cascades; the plan gate is the safeguard, so autopilot trades safety for hands-off speed — use it for routine work.
- **Cost is approximate.** ACP doesn't surface tokens, so "effort" is runs / tool-calls / agent-time, not dollars.
- **Parallel file-write safety** defaults to the orchestrator partitioning work (or opt-in per-run isolation); for unavoidable overlaps there are **opt-in advisory file locks** (`acquire_file_lock`/`release_file_lock`), but they're cooperative (agents must call them), not filesystem-enforced.
- **Recovery is bounded, not infinite** — one CEO recovery attempt; deeper self-healing (multi-round replan) is future work.
- **MVP scope**: single company, no auth, localhost.

## The browser as the universal actuator
The task range is bounded by the tools a worker holds. The single highest-leverage tool is a **browser**, because almost every "not API-able" step is just a human clicking in one (Shopify signup + minting an Admin API token, Meta Ads Manager, supplier portals). The platform gives each agent its **own browser** (`services/browser-mcp`):
- **Per-(company, agent) persistent Chrome profile** — logins/cookies persist across runs, so an agent keeps its own web identity (the "openclaw-style, one browser per agent" mechanic).
- **Tier 1 local full Chrome** (real Chrome channel, headed-capable — more human, less bot-flagged) → **Tier 2 Steel.dev cloud browser** (CDP) for bot-protected / CAPTCHA / 2FA flows (autosolve), used on local failure or `STEEL_MODE=force`.
- Opt-in (`PAPERCLIP_BROWSER_ENABLED=1`).

This turns the credential-bootstrap problem ("how does the agent get an Admin API token?") into something the agent does itself: log in → create a custom app → reveal the token → store it → hand off to the API tools. Built and mechanically verified; a live real-site run needs egress (a normal-network host) or the Steel tier. **Irreducible human bits remain**: 2FA/CAPTCHA tap-through (or Steel autosolve), billing/payment setup, and legal identity — and minting/charging stays human-gated by default.

## Bottom line
The product's edge is **legible, tunable autonomy**: a team of real agents that decomposes and executes work in parallel on a board you can read and steer, dialable from fully-supervised to fully-autonomous per task. It's more capable than a single chat agent, more legible and human-gated than an opaque autonomous coder, and more dynamic than a hand-coded agent graph.
