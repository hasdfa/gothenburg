# Backend

`@gothenburg/backend` is an Effect-TS HTTP server that exposes a JSON REST API on **port 3001**.

**Location:** `apps/backend/src/`

## File Structure

```
src/
  main.ts                 Server bootstrap, router composition, layer wiring
  lib/
    helpers.ts            Error types, request parsing, error-catching utilities
  services/
    TeamService.ts        Team CRUD (in-memory)
    ProjectService.ts     Project CRUD (in-memory)
    TaskService.ts        Task CRUD (in-memory)
    AgentService.ts       Agent templates + task assignments (in-memory)
  routes/
    teamRoutes.ts         /api/teams/*
    projectRoutes.ts      /api/projects/*  +  /api/teams/:teamId/projects
    taskRoutes.ts         /api/tasks/*     +  /api/projects/:projectId/tasks
    agentRoutes.ts        /api/agents/*    +  /api/agent-assignments/*
```

## Server Bootstrap (`main.ts`)

1. Imports all route modules and composes them into a single `HttpRouter`.
2. Adds a `GET /health` endpoint returning `{ status: "ok" }`.
3. Adds a `GET /api/users` stub returning hardcoded demo data.
4. Wraps the router with `HttpServer.serve()`.
5. Provides all service layers:
   ```
   ServerLive  (NodeHttpServer on port 3001)
   TeamServiceLive
   ProjectServiceLive
   TaskServiceLive
   AgentServiceLive
   ```
6. Runs with `NodeRuntime.runMain()`.

## Services

Every service follows the **Effect Tag + Layer** pattern:

```ts
// 1. Define the service interface via a Context Tag
export class FooService extends Context.Tag("FooService")<
  FooService,
  { readonly list: Effect.Effect<Foo[]>; /* ... */ }
>() {}

// 2. Implement with an in-memory Map
const store = new Map<string, Foo>()

// 3. Export a Layer
export const FooServiceLive = Layer.succeed(FooService, { /* impl */ })
```

### TeamService

| Method | Signature | Notes |
|---|---|---|
| `list` | `Effect<Team[]>` | Returns all teams |
| `getById` | `(id) => Effect<Team, NotFoundError>` | Fails if missing |
| `create` | `(req) => Effect<Team>` | Generates UUID + timestamps |
| `update` | `(id, req) => Effect<Team, NotFoundError>` | Partial update, bumps `updatedAt` |
| `remove` | `(id) => Effect<void, NotFoundError>` | Deletes from map |

### ProjectService

Same shape as TeamService plus:

| Method | Signature | Notes |
|---|---|---|
| `listByTeam` | `(teamId) => Effect<Project[]>` | Filters by `teamId` |
| `create` | `(req) => Effect<Project>` | Default status: `"active"` |

### TaskService

Same shape as ProjectService plus:

| Method | Signature | Notes |
|---|---|---|
| `listByProject` | `(projectId) => Effect<Task[]>` | Filters by `projectId` |
| `create` | `(req) => Effect<Task>` | Defaults: status `"backlog"`, priority `"none"` |

### AgentService

Manages two collections: **agent templates** and **task assignments**.

**Agent template methods:** `list`, `getById`, `create`, `update`, `remove`

**Assignment methods:**

| Method | Signature | Notes |
|---|---|---|
| `assign` | `(req) => Effect<AgentAssignment>` | Creates with status `"idle"` |
| `listByTask` | `(taskId) => Effect<AgentAssignment[]>` | Filters by `taskId` |
| `getAssignment` | `(id) => Effect<AgentAssignment, NotFoundError>` | |
| `updateAssignment` | `(id, req) => Effect<AgentAssignment, NotFoundError>` | |
| `removeAssignment` | `(id) => Effect<void, NotFoundError>` | |

## Helpers (`lib/helpers.ts`)

### Error Types

```ts
class NotFoundError extends Data.TaggedError("NotFoundError")<{
  readonly entity: string
  readonly id: string
}>
```

### Utility Functions

| Function | Purpose |
|---|---|
| `parseJsonBody(schema)` | Extracts JSON from the HTTP request and validates it against an Effect `Schema`. Returns the parsed value or raises a schema error. |
| `catchNotFound(effect)` | Catches `NotFoundError` and returns a **404** JSON response: `{ code: "NOT_FOUND", message: "..." }` |
| `catchParseError(effect)` | Catches schema validation errors and returns a **400** JSON response: `{ code: "VALIDATION_ERROR", message: "Invalid request body" }` |

### Route Handler Pattern

Every route handler follows this template:

```ts
HttpRouter.post(
  API.foo.create.path,
  Effect.gen(function* () {
    const svc  = yield* FooService            // inject service
    const body = yield* parseJsonBody(Schema)  // parse & validate
    const item = yield* svc.create(body)       // business logic
    return HttpServerResponse.json(item, { status: 201 })
  }).pipe(catchParseError, catchNotFound),
)
```

## Storage

All data is held in **in-memory `Map` instances** inside service layers. Data is volatile -- a server restart clears everything. This is by design for prototyping; to add persistence, replace the `*ServiceLive` layers with implementations backed by a database.

## Running

```bash
# Development (hot-reload via tsx)
pnpm dev:backend

# Production
pnpm build && node apps/backend/dist/main.js
```
