# Org & Hierarchy

The org chart isn't decorative — it determines who can delegate to whom, who gets escalated to, and how cost rolls up. This document covers how the hierarchy is modeled, edited, and used.

## The Reporting Graph

Each agent has an optional `reportsTo` field pointing at another agent. The full graph for the demo company:

```
            ┌────────────┐
            │  Atlas     │  CEO
            │  (running) │
            └──┬─────┬───┘
               │     │
        ┌──────▼┐   ┌▼──────┐
        │ Nova  │   │ Sage  │
        │ (CTO) │   │ (VPE) │
        │ idle  │   │paused │
        └───┬───┘   └───┬───┘
            │           │
            │           │
        ┌───▼───┐    ┌──▼────┐
        │ Pixel │    │ Ember │
        │  Sr E │    │  Eng  │
        │running│    │ idle  │
        └───────┘    └───────┘
```

Constraints:

- The graph must be a **tree** (or forest) — no cycles.
- An agent can have **at most one** manager (`reportsTo`).
- An agent can have **any number** of direct reports.
- The root of each tree has `reportsTo: null`. There is conventionally one root, the CEO.

## Why Hierarchy Matters

Hierarchy is load-bearing in three places:

### 1. Delegation

When agent A creates an issue and assigns it, the system enforces:

- A can assign to itself.
- A can assign to anyone in `directReports[A]` (transitively, depending on policy).
- A **cannot** assign to a sibling, manager, or unrelated agent — that requires a human.

This prevents an engineer agent from "hot-potatoing" work back up to the CEO.

### 2. Escalation

When an agent hits an approval gate or an unrecoverable error, the system escalates **up the tree**:

- First to its `reportsTo` (with a notification in their inbox).
- If no response in N minutes, to the human user.

The escalation chain is the inverse of the delegation chain.

### 3. Cost Roll-up

The Costs page lets the user view spend by agent **and** by sub-tree. Selecting "Atlas" shows the cost of Atlas plus everything under Atlas (which is the whole company). Selecting "Nova" shows Nova + Pixel.

## The Org Chart Page (`/org`)

A pan/zoom canvas showing the reporting graph as a tree of cards.

### Node (Agent Card)

Each node renders:

```
┌─────────────────────┐
│        [AT]         │  ← avatar
│       Atlas         │  ← name
│        CEO          │  ← role
│      [Running]      │  ← status badge
│  Claude Code (local)│  ← adapter (small)
└─────────────────────┘
```

Click a node → navigate to `/agents/[agentId]`.

### Canvas Controls

- **Pan** — click + drag empty space.
- **Zoom** — scroll wheel, or +/- buttons in the toolbar.
- **Fit to screen** — toolbar button, centers the graph in the viewport.

### Header Actions

- **Import company** — JSON file upload of agents, instructions, skills, and reporting structure. Useful for sharing a company template.
- **Export company** — download the current company as JSON. Strips secrets and runtime state.

## Editing Hierarchy

Hierarchy edits happen in **two** places:

### 1. Agent Detail → Configuration

Each agent has a "Reports To" dropdown that lets you reassign their manager. Changes:

- Update the agent's `reportsTo`.
- Update both the old and new manager's `directReports`.
- Trigger a server-side cycle check; if the change would create a cycle, the API rejects it with `400 cycle_detected`.

### 2. Org Chart (Drag-to-reparent — planned, not v1)

In v1, hierarchy is read-only on the org chart. Editing happens on the agent detail page.

In v2, dragging a node onto another node in the org chart will perform the reparent.

## Hierarchy in the Sidebar

The Agents section in the sidebar is a **flat list**, not a tree. Why? Because:

- The sidebar is for quick navigation, not org modeling.
- Trees in sidebars don't scale past ~10 agents.
- The org chart already exists for visualizing the tree.

The list is sorted by:

1. Status (running first, then idle, then paused, then error).
2. Name (alphabetical).

## Multi-Root Companies

A company **may** have multiple root agents (no shared CEO). The org chart renders each root tree separately, side-by-side.

Use case: parallel divisions. "Engineering" and "Marketing" rooted at separate leads.

The platform doesn't enforce a single root — that's a soft convention recommended in onboarding.

## Skill Inheritance (planned)

In v2, a manager's skills can optionally be inheritable by direct reports. Setting `Sage` to "inherit Code Analysis from Nova" means Sage gets that skill without re-configuring it. This is a v2 convenience; v1 requires per-agent configuration.

## Org Templates

Common starter trees the onboarding wizard can offer:

| Template | Roots | Members |
|----------|-------|---------|
| Solo Founder | 1 | 1 (CEO) |
| Startup Trio | 1 | 3 (CEO, CTO, Engineer) |
| Research Lab | 1 | 5 (CEO, Research Director, 3 Researchers) |
| Pod | 1 | 4 (Lead, 3 Engineers) |

A template is just a JSON document conforming to the export format. New templates are easy to add.
