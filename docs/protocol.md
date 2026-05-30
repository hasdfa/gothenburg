# Protocol

`@gothenburg/protocol` is the shared dashboard/backend contract.

## Issue Workbench Types

`Issue` includes:

- identity: `id`, `companyId`, `identifier`
- content: `title`, `description`
- workflow: `status`, `priority`, `rank`, `archivedAt`
- ownership: `assigneeIds`, `projectId`, `parentId`, `labels`
- planning: `estimate`, `dueDate`
- lifecycle: `startedAt`, `completedAt`, `cancelledAt`, `createdAt`, `updatedAt`

Issue relations use `IssueRelationType = "blocks" | "blocked_by" | "related" | "duplicates"`.

## Request Bodies

The protocol exports schemas for create/update, bulk update/delete, reorder, relation creation, and duplication:

- `IssueCreateBody`
- `IssueUpdateBody`
- `IssueBulkUpdateBody`
- `IssueBulkDeleteBody`
- `IssueReorderBody`
- `IssueRelationCreateBody`
- `IssueDuplicateBody`

## Route Catalog

`PAPERCLIP_API` contains the current application route catalog. `API` remains the starter app metadata catalog.
