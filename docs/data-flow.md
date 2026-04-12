# Data Flow

This document traces how data moves through the system, from user interaction to storage and back.

## Read Path

```
User opens /teams/abc/projects/xyz

  1. Next.js renders ProjectPage (client component)
  2. useTasks("xyz") hook calls SWR with key "/api/tasks/by-project/xyz"
  3. SWR calls fetcher("/api/tasks/by-project/xyz")
  4. fetch() hits Next.js dev server on port 5900
  5. Next.js rewrite proxies to http://localhost:3001/api/projects/xyz/tasks
  6. Effect router matches GET /api/projects/:projectId/tasks
  7. Route handler:
       const svc   = yield* TaskService        // inject service
       const tasks  = yield* svc.listByProject(projectId)
       return HttpServerResponse.json(tasks)
  8. TaskService filters in-memory Map by projectId
  9. JSON response travels back through the proxy
 10. SWR caches the response and passes it to the component
 11. React renders TaskListView or TaskBoardView
```

## Write Path (Optimistic Update)

```
User drags a task from "Todo" to "In Progress" on the kanban board

  1. DndContext onDragEnd fires with taskId and new column "in_progress"
  2. Component calls updateTask(taskId, { status: "in_progress" })
  3. useTasks hook:
       a. Optimistically patches the task in SWR's local cache
       b. UI re-renders immediately with the new status
       c. Sends PATCH /api/tasks/:id with { status: "in_progress" }
  4. fetch() proxied through Next.js rewrite to backend
  5. Effect router matches PATCH /api/tasks/:id
  6. Route handler:
       const svc  = yield* TaskService
       const body = yield* parseJsonBody(UpdateTaskRequest)   // validates schema
       const task = yield* svc.update(id, body)
       return HttpServerResponse.json(task)
  7. TaskService updates the Map entry and bumps updatedAt
  8. JSON response returns to frontend
  9. SWR revalidates: fetches fresh data from server
 10. If server response differs from optimistic data, SWR updates the cache
 11. If the PATCH had failed, SWR reverts to the previous cache state
```

## Create Path

```
User presses "c", fills out the create modal, and submits

  1. useKeyboardShortcut("c") triggers → opens TaskCreateModal
  2. User fills title, selects status/priority, clicks Create
  3. Component calls createTask(title, { description, status, priority })
  4. useTasks hook calls apiPost("/api/tasks", body)
  5. Backend creates task (UUID, defaults, timestamps), stores in Map
  6. 201 response with the new Task
  7. Hook calls mutate() to revalidate SWR cache
  8. Task appears in the list/board view
  9. Toast: "Task created"
```

## Delete Path

```
  1. Component calls apiDelete("/api/tasks/:id")
  2. Backend removes from Map, returns 204
  3. Hook calls mutate() to revalidate
  4. Task disappears from view
```

## Error Handling Flow

```
Backend validation error:

  1. POST /api/tasks with { title: "" } (missing required field)
  2. parseJsonBody(CreateTaskRequest) fails schema check
  3. catchParseError catches the error
  4. Returns 400 { code: "VALIDATION_ERROR", message: "Invalid request body" }
  5. Frontend fetcher throws (non-2xx status)
  6. SWR error state is set
  7. Toast: "Failed to create task" (error variant)

Backend not-found error:

  1. GET /api/tasks/nonexistent
  2. TaskService.getById fails with NotFoundError
  3. catchNotFound catches the error
  4. Returns 404 { code: "NOT_FOUND", message: "Task nonexistent not found" }
```

## Data Lifecycle

```
                  Create             Read              Update           Delete
                    |                  |                  |                |
  Protocol:     Schema validates   (no validation)   Schema validates   (no body)
                    |                  |                  |                |
  Backend:      UUID + defaults    Map.values()      Map.set()         Map.delete()
                timestamps         filter()          bump updatedAt
                Map.set()              |                  |                |
                    |                  |                  |                |
  Dashboard:    apiPost()          SWR cache         Optimistic patch   apiDelete()
                mutate()           auto-refresh      then PATCH         mutate()
                toast success          |              revalidate         toast success
                    |                  |              toast success          |
                    v                  v                  v                v
                 UI updates        UI renders         UI updates       UI updates
```

## SWR Cache Keys

The SWR cache is keyed by URL path. When a hook calls `mutate()`, it invalidates the matching key and triggers a refetch.

| Hook | Cache Key |
|---|---|
| `useTeams()` | `/api/teams` |
| `useProjects(teamId)` | `/api/projects/by-team/${teamId}` |
| `useAllProjects()` | `/api/projects` |
| `useTasks(projectId)` | `/api/tasks/by-project/${projectId}` |
| `useAllTasks()` | `/api/tasks` |
| `useAgents()` | `/api/agents` |
| `useTaskAgents(taskId)` | `/api/agent-assignments/by-task/${taskId}` |

Note: Creating a task via `useTasks(projectId)` revalidates that project's task list, but does **not** automatically revalidate `useAllTasks()`. The dashboard home page picks up changes on its next SWR revalidation interval or window focus.
