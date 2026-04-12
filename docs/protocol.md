# Protocol Package

`@gothenburg/protocol` is the shared contract between backend and dashboard. It defines all domain schemas using Effect `Schema` and a typed API route map.

**Location:** `packages/protocol/src/`

## File Structure

```
src/
  index.ts      Barrel re-export of all modules
  api.ts        API route contract (paths + HTTP methods)
  user.ts       User schemas
  team.ts       Team schemas
  project.ts    Project schemas
  task.ts       Task schemas
  agent.ts      Agent & assignment schemas
```

## Domain Schemas

Each module follows the same pattern:

```ts
export const EntityId = Schema.String.pipe(Schema.brand("EntityId"))
export type EntityId = typeof EntityId.Type

export const Entity = Schema.Struct({ /* fields */ })
export type Entity = typeof Entity.Type

export const CreateEntityRequest = Schema.Struct({ /* required fields */ })
export type CreateEntityRequest = typeof CreateEntityRequest.Type

export const UpdateEntityRequest = Schema.Struct({ /* optional fields */ })
export type UpdateEntityRequest = typeof UpdateEntityRequest.Type
```

### User (`user.ts`)

| Schema | Fields |
|---|---|
| `UserId` | Branded string |
| `User` | id, name, email, createdAt |
| `CreateUserRequest` | name, email |
| `ApiError` | code, message |

### Team (`team.ts`)

| Schema | Fields |
|---|---|
| `TeamId` | Branded string |
| `Team` | id, name, description, createdAt, updatedAt |
| `CreateTeamRequest` | name, description (optional) |
| `UpdateTeamRequest` | name (optional), description (optional) |

### Project (`project.ts`)

| Schema | Fields |
|---|---|
| `ProjectId` | Branded string |
| `ProjectStatus` | `"active"` \| `"archived"` |
| `Project` | id, teamId, name, description, status, createdAt, updatedAt |
| `CreateProjectRequest` | teamId, name, description (optional) |
| `UpdateProjectRequest` | name, description, status (all optional) |

### Task (`task.ts`)

| Schema | Fields |
|---|---|
| `TaskId` | Branded string |
| `TaskStatus` | `"backlog"` \| `"todo"` \| `"in_progress"` \| `"in_review"` \| `"done"` \| `"cancelled"` |
| `TaskPriority` | `"urgent"` \| `"high"` \| `"medium"` \| `"low"` \| `"none"` |
| `Task` | id, projectId, title, description, status, priority, createdAt, updatedAt |
| `CreateTaskRequest` | projectId, title, description/status/priority (optional) |
| `UpdateTaskRequest` | title, description, status, priority (all optional) |

### Agent (`agent.ts`)

| Schema | Fields |
|---|---|
| `AgentId` | Branded string |
| `Agent` | id, name, role, model, instructions, createdAt, updatedAt |
| `CreateAgentRequest` | name, role, model, instructions (optional) |
| `UpdateAgentRequest` | name, role, model, instructions (all optional) |
| `AgentAssignmentId` | Branded string |
| `AgentStatus` | `"idle"` \| `"working"` \| `"completed"` \| `"failed"` |
| `AgentAssignment` | id, taskId, agentId, status, output, logs[], assignedAt, updatedAt |
| `AssignAgentRequest` | taskId, agentId |
| `UpdateAgentAssignmentRequest` | status, output, logs (all optional) |

## API Contract (`api.ts`)

The `API` object maps every route to its path and HTTP method. Both apps import this instead of hard-coding URL strings.

```ts
export const API = {
  users: {
    list:   { path: "/api/users",     method: "GET"  },
    create: { path: "/api/users",     method: "POST" },
    get:    { path: "/api/users/:id", method: "GET"  },
  },
  teams: {
    list:   { path: "/api/teams",      method: "GET"    },
    create: { path: "/api/teams",      method: "POST"   },
    get:    { path: "/api/teams/:id",  method: "GET"    },
    update: { path: "/api/teams/:id",  method: "PATCH"  },
    delete: { path: "/api/teams/:id",  method: "DELETE" },
  },
  projects: {
    list:       { path: "/api/projects",                method: "GET"    },
    create:     { path: "/api/projects",                method: "POST"   },
    get:        { path: "/api/projects/:id",            method: "GET"    },
    update:     { path: "/api/projects/:id",            method: "PATCH"  },
    delete:     { path: "/api/projects/:id",            method: "DELETE" },
    listByTeam: { path: "/api/teams/:teamId/projects",  method: "GET"    },
  },
  tasks: {
    list:          { path: "/api/tasks",                       method: "GET"    },
    create:        { path: "/api/tasks",                       method: "POST"   },
    get:           { path: "/api/tasks/:id",                   method: "GET"    },
    update:        { path: "/api/tasks/:id",                   method: "PATCH"  },
    delete:        { path: "/api/tasks/:id",                   method: "DELETE" },
    listByProject: { path: "/api/projects/:projectId/tasks",   method: "GET"    },
  },
  agents: {
    list:   { path: "/api/agents",      method: "GET"    },
    create: { path: "/api/agents",      method: "POST"   },
    get:    { path: "/api/agents/:id",  method: "GET"    },
    update: { path: "/api/agents/:id",  method: "PATCH"  },
    delete: { path: "/api/agents/:id",  method: "DELETE" },
  },
  agentAssignments: {
    assign:     { path: "/api/agent-assignments",       method: "POST"   },
    listByTask: { path: "/api/tasks/:taskId/agents",    method: "GET"    },
    get:        { path: "/api/agent-assignments/:id",   method: "GET"    },
    update:     { path: "/api/agent-assignments/:id",   method: "PATCH"  },
    remove:     { path: "/api/agent-assignments/:id",   method: "DELETE" },
  },
} as const
```

## Package Configuration

- **ESM** (`"type": "module"`)
- **Private** workspace package (not published)
- **Direct source exports** -- `main` and `types` both point to `./src/index.ts`, so consumers import TypeScript source directly (transpiled by each app's bundler)
- **Single runtime dependency**: `effect@^3.14.0`
