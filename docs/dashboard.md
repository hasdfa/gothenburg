# Dashboard

The dashboard uses Next.js App Router and Radix Themes.

## Issues Workbench

`apps/dashboard/src/app/(dashboard)/issues/IssuesPageContent.tsx` coordinates:

- URL-backed list and board views
- quick filters for All, My issues, Unassigned, Running, Blocked, and Archived
- search, filters, sorting, and bulk actions
- issue creation with status, priority, assignees, project, labels, estimate, due date, and parent

Issue-specific components live under `apps/dashboard/src/components/issues/`:

- `IssueListView`
- `IssueBoardView`
- `BulkActionBar`
- `IssueCommandDialog`
- `IssueRelationEditor`
- `SubissueList`
- picker components for status, priority, assignee, project, labels, estimate, and dates

## Detail View

`apps/dashboard/src/app/(dashboard)/issues/[issueId]/page.tsx` provides inline editing, comments, run control, run history, activity, subissues, relations, archive, duplicate, and destructive delete.

## Design Direction

The issues UI is a dense operational command surface for a human Board supervising AI employees. It favors keyboard access, compact rows, visible live-agent state, and direct manipulation over marketing-style presentation.
