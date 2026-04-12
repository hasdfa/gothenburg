# API Reference

All endpoints are served by the backend on port 3001. The dashboard proxies `/api/*` through Next.js rewrites.

Responses are JSON. Successful mutations return the created/updated entity. Deletes return **204 No Content**.

## Health

```
GET /health
```

Response: `{ "status": "ok" }`

---

## Teams

### List teams

```
GET /api/teams
```

Response: `Team[]`

### Create team

```
POST /api/teams
Content-Type: application/json

{ "name": "string", "description"?: "string" }
```

Response: `Team` (201)

### Get team

```
GET /api/teams/:id
```

Response: `Team`
Error: `404 { "code": "NOT_FOUND", "message": "Team <id> not found" }`

### Update team

```
PATCH /api/teams/:id
Content-Type: application/json

{ "name"?: "string", "description"?: "string" }
```

Response: `Team`

### Delete team

```
DELETE /api/teams/:id
```

Response: 204

---

## Projects

### List all projects

```
GET /api/projects
```

Response: `Project[]`

### List projects by team

```
GET /api/teams/:teamId/projects
```

Response: `Project[]`

### Create project

```
POST /api/projects
Content-Type: application/json

{ "teamId": "string", "name": "string", "description"?: "string" }
```

Response: `Project` (201). Default status: `"active"`.

### Get project

```
GET /api/projects/:id
```

Response: `Project`

### Update project

```
PATCH /api/projects/:id
Content-Type: application/json

{ "name"?: "string", "description"?: "string", "status"?: "active" | "archived" }
```

Response: `Project`

### Delete project

```
DELETE /api/projects/:id
```

Response: 204

---

## Tasks

### List all tasks

```
GET /api/tasks
```

Response: `Task[]`

### List tasks by project

```
GET /api/projects/:projectId/tasks
```

Response: `Task[]`

### Create task

```
POST /api/tasks
Content-Type: application/json

{
  "projectId": "string",
  "title": "string",
  "description"?: "string",
  "status"?: "backlog" | "todo" | "in_progress" | "in_review" | "done" | "cancelled",
  "priority"?: "urgent" | "high" | "medium" | "low" | "none"
}
```

Response: `Task` (201). Defaults: status `"backlog"`, priority `"none"`.

### Get task

```
GET /api/tasks/:id
```

Response: `Task`

### Update task

```
PATCH /api/tasks/:id
Content-Type: application/json

{
  "title"?: "string",
  "description"?: "string",
  "status"?: "backlog" | "todo" | "in_progress" | "in_review" | "done" | "cancelled",
  "priority"?: "urgent" | "high" | "medium" | "low" | "none"
}
```

Response: `Task`

### Delete task

```
DELETE /api/tasks/:id
```

Response: 204

---

## Agents

### List agents

```
GET /api/agents
```

Response: `Agent[]`

### Create agent

```
POST /api/agents
Content-Type: application/json

{ "name": "string", "role": "string", "model": "string", "instructions"?: "string" }
```

Response: `Agent` (201)

### Get agent

```
GET /api/agents/:id
```

Response: `Agent`

### Update agent

```
PATCH /api/agents/:id
Content-Type: application/json

{ "name"?: "string", "role"?: "string", "model"?: "string", "instructions"?: "string" }
```

Response: `Agent`

### Delete agent

```
DELETE /api/agents/:id
```

Response: 204

---

## Agent Assignments

### Assign agent to task

```
POST /api/agent-assignments
Content-Type: application/json

{ "taskId": "string", "agentId": "string" }
```

Response: `AgentAssignment` (201). Default status: `"idle"`.

### List assignments for task

```
GET /api/tasks/:taskId/agents
```

Response: `AgentAssignment[]`

### Get assignment

```
GET /api/agent-assignments/:id
```

Response: `AgentAssignment`

### Update assignment

```
PATCH /api/agent-assignments/:id
Content-Type: application/json

{
  "status"?: "idle" | "working" | "completed" | "failed",
  "output"?: "string",
  "logs"?: "string[]"
}
```

Response: `AgentAssignment`

### Delete assignment

```
DELETE /api/agent-assignments/:id
```

Response: 204

---

## Error Responses

### 400 Validation Error

```json
{ "code": "VALIDATION_ERROR", "message": "Invalid request body" }
```

Returned when the request body fails Effect Schema validation.

### 404 Not Found

```json
{ "code": "NOT_FOUND", "message": "<Entity> <id> not found" }
```

Returned when a resource lookup by ID fails.
