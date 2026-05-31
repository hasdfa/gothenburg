# Information Architecture

This document describes the screen-by-screen structure of the dashboard, the routing scheme, and the responsibilities of each surface.

## Sidebar (Persistent Navigation)

The left sidebar is the spine of the app. It is always visible on desktop and collapsible on smaller screens.

```
┌─────────────────────────┐
│  [A] AI Research Labs   │ ← Company switcher
├─────────────────────────┤
│  [+ New Issue]          │ ← Primary action (always visible)
│  ▦ Dashboard       2 live│
│  ✉ Inbox                │
├─────────────────────────┤
│  WORK                   │
│    ⓘ Issues             │
│    ○ Routines           │
│    ◎ Goals              │
├─────────────────────────┤
│  PROJECTS         (+)   │ ← Collapsible, with create action
│    ☰ Onboarding         │
│    ☰ Core Platform      │
├─────────────────────────┤
│  AGENTS           (+)   │ ← Collapsible, with create action
│    ● Atlas    [live]    │ ← status dot + live badge
│    ● Nova               │
│    ● Sage               │ ← yellow dot = paused
│    ● Pixel    [live]    │
│    ● Ember              │
├─────────────────────────┤
│  COMPANY                │
│    ⛬ Org                │
│    ★ Skills             │
│    ⓘ Costs              │
│    ⌁ Activity           │
│    ⚙ Settings           │
├─────────────────────────┤
│  [BO] Board             │ ← Current user menu
└─────────────────────────┘
```

### Sidebar Rules

- **Live count** on Dashboard reflects the number of agents whose status is `running`.
- **Status dot** on an agent reflects its current `AgentStatus`:
  - green = `running`
  - gray = `idle`
  - yellow = `paused`
  - red = `error`
- **Live badge** appears next to an agent's name only when status is `running`.
- **Sections** (Projects, Agents) are collapsible; the Work and Company sections are not.
- The **+** action on Projects/Agents opens a create modal.

## Routing Scheme

The dashboard uses Next.js App Router with a route group `(dashboard)` for the shell layout.

| Route | Purpose |
|-------|---------|
| `/` | Main dashboard (live activity, stats, charts) |
| `/inbox` | Notifications and approval requests |
| `/issues` | Issues list (List + Board views) |
| `/issues/[issueId]` | Issue detail (chat + properties) |
| `/routines` | Scheduled recurring tasks |
| `/goals` | Goals list |
| `/goals/[goalId]` | Goal detail |
| `/projects/[projectSlug]` | Project view (filtered issues + members) |
| `/agents` | Agents grid |
| `/agents/[agentId]` | Agent detail (tabs: Dashboard / Instructions / Skills / Configuration / Runs / Budget) |
| `/agents/[agentId]/runs/[runId]` | Run detail (full tool-call trace) |
| `/org` | Org chart (pan/zoom canvas) |
| `/skills` | Skill library |
| `/costs` | Cost tracking (tabs: Overview / Budgets / Providers / Finance) |
| `/activity` | Activity feed |
| `/settings` | Company-wide settings |
| `/onboarding` | First-time wizard |

## Screen Responsibilities

### Dashboard (`/`)
**Goal:** show the live state of the company in one screen.

Sections (top to bottom, left to right):
1. **Live Agent Activity** — running agents with expandable tool-call traces.
2. **Stats Cards** — Agents Enabled, Tasks In Progress, Month Spend, Pending Approvals.
3. **Charts** — Run Activity, Issues by Status (14-day windows).
4. **Recent Activity** — timestamped audit feed (right rail).
5. **Recent Tasks** — quick-jump list (right rail).

### Issues List (`/issues`)
**Goal:** find, filter, and prioritize work.

- Header: search, View toggle (List / Board), New Issue button.
- List view: rows with status badge, title, ID, live indicator, priority, assignee.
- Board view: Kanban columns by `IssueStatus`.
- Filter / Sort / Group are available but not blocking for v1.

### Issue Detail (`/issues/[issueId]`)
**Goal:** make an issue feel like a Linear/Slack hybrid — fully resolvable in one screen.

- **Breadcrumb**: Issues / AIR-N
- **Header**: status badge, ID, Live indicator, project link, action menu.
- **Title** (editable inline).
- **Description** (rich text).
- **Tabs**: Chat | Activity | Related work
  - **Chat**: agent and human messages with collapsible tool-call traces; reply input at bottom.
  - **Activity**: status changes, assignee changes, label edits.
  - **Related work**: parent / sub-issues / blocked-by / blocking.
- **Properties Sidebar** (right): status, priority, labels, assignee, project, parent, blockers, sub-issues, reviewers, created/updated metadata.

### Agent Detail (`/agents/[agentId]`)
**Goal:** give the user everything they need to manage one agent.

- **Header**: avatar (xl), name, role, status badge, adapter, action buttons (Assign Task, Run Heartbeat, Pause/Resume).
- **Tabs**:
  - **Dashboard** — live run card, stats grid (active issues, total runs, total tokens, total cost), recent issues.
  - **Instructions** — system prompt and behavioral guidelines.
  - **Skills** — tools and capabilities available.
  - **Configuration** — adapter, model, max tokens, temperature.
  - **Runs** — recent runs with status, tool-call count, tokens, cost.
  - **Budget** — input/output/cached token breakdown, total cost.

### Org Chart (`/org`)
**Goal:** visualize reporting structure.

- Pan/zoom SVG canvas.
- Node = agent: avatar, name, role, status badge, adapter.
- Edges = `reportsTo` relationships.
- Header actions: Import company, Export company.
- Toolbar: Zoom in / Zoom out / Fit to screen.

### Costs (`/costs`)
**Goal:** make spending visible and controllable.

- Time filters: Month to Date | Last 7 Days | Last 30 Days | Year to Date | All Time | Custom.
- Summary cards: Inference spend, Budget status, Finance net, Finance events count.
- Tabs: Overview | Budgets | Providers | Finance.
- Per-agent and per-project breakdowns.

### Goals (`/goals`)
**Goal:** track high-level outcomes.

- Card list with scope badge (`company` / `team` / `project`) and status (`active` / `completed` / `cancelled`).
- New Goal button → modal.

### Onboarding Wizard (`/onboarding`)
**Goal:** zero-to-running-company in under 2 minutes.

Four-step stepper:
1. **Company** — name, mission.
2. **Agent** — name, adapter (Claude Code / Codex), model, environment test.
3. **Task** — title, description (pre-filled with CEO instructions).
4. **Launch** — summary, "Create & Open Issue" button.

## Layout Conventions

- **Max content width** in detail pages: `1000px` (agent detail), `1200px` (issue detail with sidebar), full-width for canvases (org chart).
- **Sidebar width**: `240px` (CSS variable `--sidebar-width`).
- **Header height**: `56px`.
- **Spacing scale**: 4 / 8 / 12 / 16 / 24 / 32 px (Radix Themes default).
- **Border radius**: 6 / 8 / 10 px depending on element size.
