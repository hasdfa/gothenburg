# API Reference

## Health

- `GET /health` returns backend liveness and the default company id.
- `GET /api/app` returns app metadata.

## Issues

- `GET /api/issues` lists issues.
  - Filters: `status`, `priority`, `assigneeId`, `projectId`, `parentId`, `label`, `search`.
  - Workbench filters: `assigneeId=none`, `archived=exclude|include|only`, `blocked=true`, `running=true`, `due=overdue|soon|none`.
  - Sorting: `sort=rank|created|updated|priority|identifier|dueDate`, `dir=asc|desc`.
- `GET /api/issues/:issueId` accepts either internal id or identifier.
- `POST /api/issues` creates an issue with title, description, status, priority, assignees, project, parent, labels, estimate, and due date.
- `PATCH /api/issues/:issueId` updates editable issue fields.
- `DELETE /api/issues/:issueId` permanently deletes an issue.
- `POST /api/issues/reorder` rewrites rank order for a status column.
- `PATCH /api/issues/bulk` applies bulk field, label, assignee, and archive changes.
- `POST /api/issues/bulk-delete` permanently deletes many issues.
- `POST /api/issues/:issueId/duplicate` duplicates core issue fields.

## Issue Relations

- `GET /api/issues/:issueId/relations` returns resolved relations.
- `POST /api/issues/:issueId/relations` adds `blocks`, `blocked_by`, `related`, or `duplicates`.
- `DELETE /api/issues/:issueId/relations/:relationId` removes a relation.

## Comments And Runs

- `GET /api/issues/:issueId/messages` lists issue chat messages.
- `POST /api/issues/:issueId/messages` adds a message and can target an agent assignee.
- `GET /api/runs`, `GET /api/runs/:runId`, `POST /api/agents/:agentId/runs`, `POST /api/runs/:runId/cancel`, and `GET /api/runs/:runId/events` support live agent work.

## Supporting Resources

The dashboard also uses company, agents, projects, goals, activity, agent configuration, MCP server, ACP registry, and hire proposal endpoints defined in `PAPERCLIP_API`.
