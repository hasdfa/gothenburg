# Paperclip Platform Documentation

This directory contains the complete specification for the **Paperclip-style AI agent collaboration platform** — a system where users build a "company" of AI agents, define an org structure, assign tasks, and let the agents collaborate to ship work.

The documentation is the result of:
1. Live exploration of the original Paperclip product via Playwright
2. Implementation of a working frontend prototype (Next.js + Radix UI)
3. Schema design for the protocol layer (Effect Schema)

## Table of Contents

| # | Document | Purpose |
|---|----------|---------|
| 1 | [Vision & Core Concepts](./01-vision.md) | What the platform is, who it's for, and the mental model |
| 2 | [Information Architecture](./02-information-architecture.md) | Navigation, screens, and routing |
| 3 | [Data Model](./03-data-model.md) | Entities, relationships, and lifecycle |
| 4 | [Agent System](./04-agent-system.md) | How agents are configured, run, and managed |
| 5 | [Issues & Collaboration](./05-issues-and-collaboration.md) | Issue tracking, chat, and assignment flow |
| 6 | [Runs & Tool Calls](./06-runs-and-tool-calls.md) | Execution model — how work actually happens |
| 7 | [Org & Hierarchy](./07-org-and-hierarchy.md) | Reporting structure and delegation |
| 8 | [Costs & Budgets](./08-costs-and-budgets.md) | Token/dollar tracking and limits |
| 9 | [Design System](./09-design-system.md) | UI patterns, statuses, colors, typography |
| 10 | [API Contract](./10-api-contract.md) | REST endpoints and payload shapes |
| 11 | [Roadmap](./11-roadmap.md) | What's built, what's mocked, what's next |

## Quick Start for New Contributors

1. Read [01-vision.md](./01-vision.md) to understand what we're building.
2. Skim [03-data-model.md](./03-data-model.md) for the entity vocabulary.
3. Review [09-design-system.md](./09-design-system.md) before touching UI.
4. Check [11-roadmap.md](./11-roadmap.md) to see where to plug in.

## Where Things Live

```
apps/dashboard/      Next.js 15 frontend (App Router)
apps/backend/        Effect-TS HTTP server
packages/protocol/   Shared schemas (Effect Schema) and route definitions
.docs/               This documentation
```
