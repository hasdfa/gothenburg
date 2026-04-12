# Dashboard

`@gothenburg/dashboard` is a Next.js 15 (App Router) frontend using Radix Themes, SWR, and @dnd-kit for drag-and-drop.

**Location:** `apps/dashboard/src/`

## File Structure

```
src/
  app/
    layout.tsx                              Root layout (Theme, Sidebar, ToastProvider)
    globals.css                             Dark theme overrides, animations
    page.tsx                                "/" dashboard home
    settings/
      page.tsx                              /settings (placeholder)
    teams/
      [teamId]/
        layout.tsx                          Team context (pass-through)
        page.tsx                            Team detail -- project grid
        projects/
          [projectId]/
            page.tsx                        Project board (list + kanban views)
            tasks/
              [taskId]/
                page.tsx                    Task detail (placeholder)
  components/
    layout/
      Sidebar.tsx                           Persistent sidebar navigation
    dashboard/
      DashboardSummary.tsx                  Stat cards (total, todo, in-progress, done, urgent)
      ProjectCards.tsx                       Project card grid with task breakdowns
      RecentTasksList.tsx                    Latest 8 tasks across all projects
    tasks/
      TaskViewToggle.tsx                    List / Board segmented control
      TaskFilters.tsx                        Status, priority, sort controls
      TaskListView.tsx                       Table-style task list
      TaskBoardView.tsx                      Kanban board with drag-and-drop
      TaskDetailPanel.tsx                    Side panel for editing a task
      TaskCreateModal.tsx                    Dialog for creating tasks
      TaskCard.tsx                           Draggable card (board view)
      TaskRow.tsx                            Clickable row (list view)
      TaskStatusBadge.tsx                    Colored dot + label
      TaskPriorityBadge.tsx                  Colored pill badge
      TaskPriorityIcon.tsx                   Priority icon (AlertTriangle, etc.)
    shared/
      ToastProvider.tsx                      Toast notification system (context-based)
      Breadcrumbs.tsx                        Breadcrumb nav with optional links
      KanbanColumn.tsx                       Droppable column for board view
  hooks/
    use-teams.ts                             Team list + create
    use-projects.ts                          Projects by team + create
    use-all-projects.ts                      All projects (dashboard)
    use-tasks.ts                             Tasks by project + create/update (optimistic)
    use-all-tasks.ts                         All tasks (dashboard)
    use-agents.ts                            Agents + task assignments
    use-keyboard-shortcut.ts                 Keyboard shortcut binding
    use-toast.ts                             Toast context consumer
  lib/
    api.ts                                   fetcher, apiPost, apiPatch, apiDelete
    constants.ts                             TASK_STATUSES, TASK_PRIORITIES
    format-date.ts                           formatRelativeTime()
```

## Pages

### `/` -- Dashboard Home

Renders three sections:

1. **DashboardSummary** -- stat cards (total tasks, todo, in-progress, done, urgent)
2. **RecentTasksList** -- most recent 8 tasks sorted by `createdAt`
3. **ProjectCards** -- all projects across all teams with per-project task breakdowns

Uses `useAllTasks()` and `useAllProjects()` hooks.

### `/teams/[teamId]` -- Team Detail

Displays a grid of project cards for a single team. Uses `useProjects(teamId)` and links to each project's board view.

### `/teams/[teamId]/projects/[projectId]` -- Project Board

The main working view. Features:

- **View toggle** -- switch between list and kanban board
- **Filters** -- filter by status, priority; sort by createdAt/status/priority/title
- **Task list view** -- table rows, click to open detail panel
- **Kanban board view** -- drag tasks between status columns to update status
- **Task detail panel** -- slide-in panel (480px) for editing title, description, status, priority
- **Create modal** -- dialog to create a new task (supports pre-selected status from kanban column)
- **Keyboard shortcuts** -- `c` opens create modal, `Escape` closes detail panel

### `/settings` -- Settings

Placeholder page.

## Components

### Layout

**Sidebar** -- persistent left sidebar (240px):
- Workspace branding
- Nav links: Dashboard, My Tasks, Settings
- Teams list with collapsible project sublists
- Auto-selects first team or derives current team/project from the URL
- Highlights active route

### Task Components

**TaskBoardView** -- Kanban board using `@dnd-kit`:
- Columns correspond to `TASK_STATUSES` from constants
- `DndContext` with `closestCorners` collision detection
- `DragOverlay` renders a ghost card during drag
- On drop: calls `updateTask(taskId, { status: newColumn })` immediately
- Sensors: pointer + keyboard

**TaskDetailPanel** -- fixed right panel:
- Editable title (input, blur-to-save)
- Editable description (textarea, blur-to-save)
- Status and priority `<Select>` dropdowns
- Metadata section: created/updated timestamps
- Agent assignments section (stub)
- Closes on Escape

**TaskCreateModal** -- Radix `Dialog`:
- Fields: title (required), description, status, priority
- Validates title is non-empty
- Accepts a `defaultStatus` prop (used when adding from a kanban column)
- Shows loading spinner during submission

### Shared

**ToastProvider** -- React context providing `toast(message, variant?, duration?)`:
- Variants: `success` (green), `error` (red), `info` (blue)
- Auto-dismisses after 3 seconds
- Renders in fixed bottom-right corner

**KanbanColumn** -- droppable container for board view:
- Accepts `@dnd-kit` droppable
- Shows column header with task count
- Scrollable content
- "Add task" button at bottom
- Visual highlight on drag-over

## Hooks

All data hooks use **SWR** (`useSWR`) with the shared `fetcher` from `lib/api.ts`.

| Hook | Key | Returns |
|---|---|---|
| `useTeams()` | `/api/teams` | `teams`, `createTeam`, `mutate` |
| `useProjects(teamId)` | `/api/projects/by-team/:teamId` | `projects`, `createProject`, `mutate` |
| `useAllProjects()` | `/api/projects` | `projects`, `mutate` |
| `useTasks(projectId)` | `/api/tasks/by-project/:projectId` | `tasks`, `createTask`, `updateTask`, `mutate` |
| `useAllTasks()` | `/api/tasks` | `tasks`, `mutate` |
| `useAgents()` | `/api/agents` | `agents` |
| `useTaskAgents(taskId)` | `/api/agent-assignments/by-task/:taskId` | agent assignments |

### Optimistic Updates (`useTasks`)

`updateTask(taskId, updates)`:
1. Optimistically patches the task in the local SWR cache.
2. Sends `PATCH /api/tasks/:id` to the backend.
3. On success: SWR revalidates from the server.
4. On failure: SWR reverts to the previous cache state.

### Keyboard Shortcuts (`useKeyboardShortcut`)

```ts
useKeyboardShortcut("c", () => openCreateModal(), { ignoreInputs: true })
useKeyboardShortcut("Escape", () => closePanel())
```

Supports modifier keys (`Meta`, `Ctrl`, `Shift`, `Alt`) and compound combos. Suppresses events when focus is inside an input/textarea unless the key is `Escape`.

## Library Utilities

### `lib/api.ts`

| Function | Purpose |
|---|---|
| `fetcher(url)` | SWR fetcher -- `fetch(url)`, throws on non-2xx |
| `apiPost<T>(url, body)` | POST JSON, returns parsed response |
| `apiPatch<T>(url, body)` | PATCH JSON, returns parsed response |
| `apiDelete(url)` | DELETE, returns void |

### `lib/constants.ts`

```ts
TASK_STATUSES = [
  { value: "backlog",     label: "Backlog",     color: "var(--gray-8)"   },
  { value: "todo",        label: "Todo",        color: "var(--gray-11)"  },
  { value: "in_progress", label: "In Progress", color: "var(--yellow-9)" },
  { value: "in_review",   label: "In Review",   color: "var(--blue-9)"   },
  { value: "done",        label: "Done",        color: "var(--green-9)"  },
  { value: "cancelled",   label: "Cancelled",   color: "var(--red-8)"    },
]

TASK_PRIORITIES = [
  { value: "urgent", label: "Urgent", color: "var(--red-9)"    },
  { value: "high",   label: "High",   color: "var(--orange-9)" },
  { value: "medium", label: "Medium", color: "var(--yellow-9)" },
  { value: "low",    label: "Low",    color: "var(--blue-9)"   },
  { value: "none",   label: "None",   color: "var(--gray-8)"   },
]
```

### `lib/format-date.ts`

`formatRelativeTime(date)` -- returns human-readable relative timestamps ("just now", "5m ago", "2d ago", etc.).

## Styling

- **Radix Themes** for all layout and component primitives (no raw HTML for UI elements)
- **CSS variables** in `globals.css` override the dark theme:
  - `--color-background: #0f0f14` (very dark navy)
  - `--color-panel-solid: #18181f`
  - `--sidebar-bg: #141419`
- **Animations**: `slideIn`, `slideUp`, `fadeIn` keyframes for panels, toasts, modals
- **Custom scrollbar**: semi-transparent gray thumb on dark track
- **No inline `style=` for layout** -- Radix spacing props (`p`, `m`, `gap`, etc.) are used instead

## Next.js Configuration

```ts
// next.config.ts
{
  reactStrictMode: true,
  transpilePackages: ["@gothenburg/protocol"],
  rewrites: () => [
    { source: "/api/:path*", destination: "http://localhost:3001/api/:path*" }
  ]
}
```

Dashboard runs on **port 5900** (`next dev -p 5900`).

## Running

```bash
pnpm dev:dashboard    # Next.js dev server on port 5900
pnpm build            # Production build (protocol first, then dashboard)
```
