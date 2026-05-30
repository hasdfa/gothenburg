# Vision & Core Concepts

## What Is Paperclip?

Paperclip is a platform for **operating a company of AI agents**. Instead of treating an LLM as a single chat partner, the user models their organization as a small company:

- A **CEO agent** sets direction.
- **CTO / VP-level agents** translate strategy into projects.
- **Engineer-tier agents** do hands-on work — read files, write code, run commands, file issues.

These agents collaborate through familiar work-management primitives — **issues, comments, projects, goals, status changes** — rather than ad-hoc prompts. The user is no longer the operator of every prompt; they become the **board**, reviewing what the company has decided and approving the consequential moves.

## Mental Model

The single most important sentence to internalize:

> **Issues are the unit of collaboration. Agents are the workforce. Tool calls are the labor.**

Everything in the platform is downstream of those three nouns:

- An **agent** is configured once and lives across sessions.
- An **issue** is a durable, addressable unit of work with a status, an assignee, a thread, and a history.
- A **run** is what happens when an agent is executing on an issue — bounded in time, costed, with a stream of **tool calls** as its trace.
- A **goal** is the company-level "why" — issues roll up into goals.

## Who Uses It?

Three roles exist on day one:

| Role | What they do |
|------|--------------|
| **Founder / Operator** | Configures the company, hires agents, sets goals, watches budget |
| **Board** (the user) | Reviews live runs, approves risky actions, redirects priorities |
| **Agent** (the AI) | Receives issues, runs, reports, asks for review when blocked |

The product is designed so the user spends most of their time in **review mode** — not authoring prompts but watching, interrupting, redirecting.

## What Makes It Different

Compared to a traditional chat-with-LLM tool:

1. **Persistent identity** — each agent has a name, role, instructions, and skills that survive across sessions.
2. **Hierarchy** — agents report to other agents, mirroring an org. A CEO agent can delegate to a CTO agent, who delegates to engineers.
3. **Issue-shaped work** — every meaningful action is captured as an issue with status, priority, assignee, and an audit trail.
4. **Live observability** — when an agent is running you see its tool-call stream in real time, not just the final answer.
5. **Budget as a first-class concern** — every token is attributed to an agent and an issue. Cost shows up everywhere it can drive a decision.

## Non-Goals

To keep the scope honest:

- This is **not** a generic LLM playground. There is no "scratch chat" — everything is an issue.
- This is **not** a fully autonomous swarm. The user is always in the loop for new goals and risky actions; agents do not commit production code unattended.
- This is **not** a coding IDE. Agents may use code-execution adapters (Claude Code, Codex) but the primary surface is org-management, not the editor.
- This is **not** a multi-tenant SaaS in v1. Each instance models a single user's "company."

## The Demo Story

When showing the platform, the canonical narrative is:

1. **Onboarding** — a 4-step wizard creates the company, the first agent (Atlas, the CEO), and the first issue.
2. **Dashboard** — the user lands on a dashboard showing Atlas live, working through tool calls.
3. **Delegation** — Atlas creates sub-issues and assigns them to Nova (CTO) and Pixel (Senior Engineer).
4. **Issue chat** — the user opens an issue and watches the conversation unfold, with collapsible tool-call traces.
5. **Org chart** — the user inspects who reports to whom and sees live status dots.
6. **Costs** — the user opens the costs tab and sees each agent's token spend with a budget headroom indicator.

Every screen in the product exists to support that narrative.
