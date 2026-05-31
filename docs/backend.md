# Backend

The backend is a small HTTP server in `apps/backend/src/main.ts` with routes registered in `apps/backend/src/handlers/index.ts`.

## Issue Workbench Persistence

SQLite tables:

- `issues` stores workflow state, rank, assignees, labels, estimate, due date, lifecycle timestamps, and archive state.
- `issue_relations` stores normalized issue relations.
- `messages`, `runs`, `run_events`, and `activity_entries` provide chat, live agent work, event streaming, and audit history.

Schema changes are additive and handled by lightweight `ALTER TABLE` migrations in `openDatabase`.

## Ranking And Lifecycle

- New issues are appended to the end of their status with `rank = max(rank) + 1000`.
- Board reorder normalizes a column to `1000, 2000, ...`.
- Moving into `in_progress`, `in_review`, or `done` sets `startedAt` if it is empty.
- Moving into `done` sets `completedAt`.
- Moving into `cancelled` sets `cancelledAt`.
- Reopening clears the matching terminal timestamp.

## Relations

- `blocked_by` is stored as the inverse of `blocks`.
- `related` and `duplicates` are symmetric and stored in canonical id order.
- Self-relations are rejected.

## Verification

Backend tests live in `apps/backend/src/repos/issues.test.ts`.
