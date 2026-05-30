# API Contract

The backend exposes a REST API consumed by the dashboard. The contract is defined in `packages/protocol/src/paperclip.ts` as the `PAPERCLIP_API` constant, which serves as the single source of truth for both client and server.

## Conventions

- **Base path**: `/api`
- **Auth**: bearer token in `Authorization` header. Token is scoped to a single Company.
- **Content type**: `application/json` for both requests and responses.
- **IDs**: prefer DB IDs (`agent_001`) in API paths. Identifier-shaped IDs (`AIR-1`) are accepted on issue endpoints for human-pasted URLs.
- **Timestamps**: ISO 8601 with `Z` suffix.
- **Errors**: standard HTTP codes with a body of `{ error: string, code: string, details?: unknown }`.

## Endpoint Index

### Company

| Method | Path | Body | Returns |
|--------|------|------|---------|
| GET | `/company` | — | `Company` |
| PATCH | `/company` | partial `Company` | `Company` |

### Agents

| Method | Path | Body | Returns |
|--------|------|------|---------|
| GET | `/agents` | — | `Agent[]` |
| GET | `/agents/:agentId` | — | `Agent` |
| POST | `/agents` | partial `Agent` | `Agent` |
| PATCH | `/agents/:agentId` | partial `Agent` | `Agent` |
| POST | `/agents/:agentId/pause` | — | `Agent` |
| POST | `/agents/:agentId/resume` | — | `Agent` |

### Issues

| Method | Path | Body | Returns |
|--------|------|------|---------|
| GET | `/issues` | (query: `?status=`, `?assigneeId=`, `?projectId=`) | `Issue[]` |
| GET | `/issues/:issueId` | — | `Issue` |
| POST | `/issues` | partial `Issue` | `Issue` |
| PATCH | `/issues/:issueId` | partial `Issue` | `Issue` |
| GET | `/issues/:issueId/messages` | — | `Message[]` |
| POST | `/issues/:issueId/messages` | `{ content, authorId, authorType }` | `Message` |

### Projects

| Method | Path | Body | Returns |
|--------|------|------|---------|
| GET | `/projects` | — | `Project[]` |
| GET | `/projects/:projectId` | — | `Project` |
| POST | `/projects` | partial `Project` | `Project` |

### Goals

| Method | Path | Body | Returns |
|--------|------|------|---------|
| GET | `/goals` | — | `Goal[]` |
| GET | `/goals/:goalId` | — | `Goal` |
| POST | `/goals` | partial `Goal` | `Goal` |

### Runs

| Method | Path | Body | Returns |
|--------|------|------|---------|
| GET | `/runs` | (query: `?agentId=`, `?issueId=`) | `Run[]` |
| GET | `/runs/:runId` | — | `Run` |

### Activity

| Method | Path | Body | Returns |
|--------|------|------|---------|
| GET | `/activity` | (query: `?since=`, `?actorId=`, `?targetId=`) | `ActivityEntry[]` |

### Costs

| Method | Path | Body | Returns |
|--------|------|------|---------|
| GET | `/costs/summary` | (query: `?from=`, `?to=`) | `CostSummary` |
| GET | `/costs/by-agent` | (query: `?from=`, `?to=`) | `{ agentId, tokens, cost }[]` |

## Error Codes

Stable codes returned in error responses:

| Code | Meaning |
|------|---------|
| `not_found` | Resource doesn't exist or isn't visible to this caller |
| `validation_failed` | Request body failed schema check (details in `details.fieldErrors`) |
| `cycle_detected` | Reporting hierarchy change would create a cycle |
| `scope_denied` | Tool call attempted outside its allowlist |
| `cap_exceeded` | A budget cap was hit |
| `invalid_state` | State transition not allowed (e.g. assigning a `done` issue) |
| `unauthorized` | Missing or invalid bearer token |
| `forbidden` | Token valid but action not allowed for this caller |
| `rate_limited` | Too many requests |
| `internal_error` | Server-side bug; report it |

## Streaming

Endpoints that stream live updates use Server-Sent Events:

- `GET /runs/:runId/events` — `RunEvent` stream for a live run.
- `GET /issues/:issueId/events` — `IssueEvent` stream (new messages, status changes).
- `GET /activity/stream` — global `ActivityEntry` stream.

Each event has the shape:

```
event: <eventType>
data: <json>

```

Clients reconnect with `Last-Event-ID` to resume.

## Validation

All request bodies are validated server-side with the Effect Schema definitions from `@gothenburg/protocol`. The same schemas are used client-side to type the responses, guaranteeing parity.

When a body fails validation, the response is `400 validation_failed` with:

```json
{
  "error": "Validation failed",
  "code": "validation_failed",
  "details": {
    "fieldErrors": {
      "title": ["String must contain at least 1 character"],
      "priority": ["Expected 'critical' | 'high' | 'medium' | 'low', got 'urgent'"]
    }
  }
}
```

## Pagination

List endpoints that may return many rows use cursor pagination:

```
GET /issues?limit=50&cursor=eyJpZCI6Iml...

→ {
    items: Issue[],
    nextCursor: string | null
  }
```

The cursor is opaque — clients should not parse it. Default limit: 50, max: 200.

## Idempotency

POST endpoints accept an `Idempotency-Key` header. Two requests with the same key within 24h return the same response (the second is replayed from cache). Use this for any client-initiated create where retries are possible.

## Webhooks (planned)

Companies will be able to register webhooks for selected event types:

```
POST /webhooks
{
  url: "https://example.com/hook",
  events: ["issue_created", "run_completed", "budget_warning"],
  secret: "..." 
}
```

Each event payload is signed with the secret in the `X-Paperclip-Signature` header.

## Versioning

The API is currently unversioned. When breaking changes ship, we'll introduce `/api/v2` paths and keep `/api` (=v1) running for 12 months minimum.

Backwards-compatible changes (new fields, new endpoints, new optional query params) ship without a version bump.
