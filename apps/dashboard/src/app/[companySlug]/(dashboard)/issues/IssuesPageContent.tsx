"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
  Badge,
  Button,
  Dialog,
  Flex,
  Heading,
  Select,
  SegmentedControl,
  Text,
  TextArea,
  TextField,
} from "@radix-ui/themes"
import { Archive, Bot, Columns3, List, Plus, Search } from "lucide-react"
import {
  BOARD_ASSIGNEE_ID,
  type Issue,
  type IssueStatus,
  type Priority,
} from "@gothenburg/protocol"
import { api, type IssueListQuery } from "../../../../lib/api"
import { useCompanyHref } from "../../../../lib/activeCompany"
import { useKeyboardShortcuts } from "../../../../lib/useKeyboardShortcuts"
import {
  useAgents,
  useIssues,
  useLabels,
  useMutation,
  useProjects,
  useRelations,
} from "../../../../lib/hooks"
import { ACTIVE_STATUSES, NUMBER_TO_STATUS } from "../../../../components/common/issueEnums"
import { BulkActionBar } from "../../../../components/issues/BulkActionBar"
import { FilterBar, parseQueryFromSearchParams } from "../../../../components/issues/FilterBar"
import { IssueAssigneePicker } from "../../../../components/issues/IssueAssigneePicker"
import { IssueBoardView } from "../../../../components/issues/IssueBoardView"
import { IssueCommandDialog } from "../../../../components/issues/IssueCommandDialog"
import { IssueInspectorPanel } from "../../../../components/issues/IssueInspectorPanel"
import { IssueLabelEditor } from "../../../../components/issues/IssueLabelEditor"
import { IssueListView } from "../../../../components/issues/IssueListView"
import { IssuePriorityPicker } from "../../../../components/issues/IssuePriorityPicker"
import { IssueProjectPicker } from "../../../../components/issues/IssueProjectPicker"
import { IssueStatusPicker } from "../../../../components/issues/IssueStatusPicker"
import { KeyboardShortcutsDialog } from "../../../../components/issues/KeyboardShortcutsDialog"
import { StatusBadge } from "../../../../components/common/StatusBadge"
import styles from "./page.module.css"

type ViewMode = "list" | "board"

const issueFilterKeys = [
  "status",
  "priority",
  "assigneeId",
  "projectId",
  "parentId",
  "label",
  "search",
  "sort",
  "dir",
  "archived",
  "blocked",
  "running",
  "due",
]

const issueFilterSignalKeys = issueFilterKeys.filter((key) => key !== "sort" && key !== "dir")

const isViewMode = (value: string | null): value is ViewMode =>
  value === "list" || value === "board"

export function IssuesPageContent() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const href = useCompanyHref()
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  const rawView = searchParams.get("view")
  const view: ViewMode = isViewMode(rawView) ? rawView : "list"
  const query = useMemo<IssueListQuery>(() => {
    const parsed = parseQueryFromSearchParams(new URLSearchParams(searchParams.toString()))
    if (view === "board" && !parsed.sort) return { ...parsed, sort: "rank", dir: "asc" }
    return parsed
  }, [searchParams, view])

  const [searchDraft, setSearchDraft] = useState(query.search ?? "")
  const [createOpen, setCreateOpen] = useState(false)
  const [commandOpen, setCommandOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [lastSelectedIndex, setLastSelectedIndex] = useState<number | null>(null)
  const [notice, setNotice] = useState<{ tone: "success" | "error"; message: string } | null>(null)

  const { data: issues, loading, error: issuesError, refresh } = useIssues(query)
  const { data: agents } = useAgents()
  const { data: projects } = useProjects()
  const { data: labels, refresh: refreshLabels } = useLabels()
  const { data: relations } = useRelations()
  const all = issues ?? []

  // Map each issue to the identifiers of the issues blocking it (stored edges
  // are all `blocks`: source blocks target → target is blocked by source).
  const blockedBy = useMemo(() => {
    const byId = new Map(all.map((i) => [i.id, i]))
    const map: Record<string, string[]> = {}
    for (const rel of relations ?? []) {
      if (rel.type !== "blocks") continue
      const blocker = byId.get(rel.sourceIssueId)
      // Only show a live block: a blocker that's still open. Once it's done or
      // cancelled the edge no longer gates the card.
      if (blocker && (blocker.status === "done" || blocker.status === "cancelled")) continue
      ;(map[rel.targetIssueId] ??= []).push(blocker?.identifier ?? rel.sourceIssueId)
    }
    return map
  }, [relations, all])
  const hasActiveFilters = issueFilterSignalKeys.some((key) => searchParams.has(key))

  const updateMutation = useMutation((args: { id: string; patch: Partial<Issue> }) =>
    api.issues.update(args.id, args.patch)
  )
  const bulkMutation = useMutation((input: Parameters<typeof api.issues.bulkUpdate>[0]) =>
    api.issues.bulkUpdate(input)
  )
  const reorderMutation = useMutation((input: { status: IssueStatus; orderedIssueIds: string[] }) =>
    api.issues.reorder(input)
  )
  const deleteMutation = useMutation((ids: string[]) => api.issues.bulkDelete(ids))
  const duplicateMutation = useMutation((id: string) => api.issues.duplicate(id))

  const selectedIssues = all.filter((issue) => selectedIds.has(issue.id))
  const inspectedIssue = selectedIssues.length === 1 ? selectedIssues[0] : null

  useEffect(() => {
    setSearchDraft((draft) => (draft === (query.search ?? "") ? draft : query.search ?? ""))
  }, [query.search])

  useEffect(() => {
    setSelectedIds((current) => new Set([...current].filter((id) => all.some((issue) => issue.id === id))))
  }, [all])

  useEffect(() => {
    if (searchParams.get("create") === "1") setCreateOpen(true)
  }, [searchParams])

  useEffect(() => {
    if (!notice) return undefined
    const timeout = window.setTimeout(
      () => setNotice(null),
      notice.tone === "success" ? 2800 : 6000
    )
    return () => window.clearTimeout(timeout)
  }, [notice])

  const replaceParams = (mutate: (params: URLSearchParams) => void) => {
    const next = new URLSearchParams(searchParams.toString())
    mutate(next)
    const qs = next.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }

  const setCreateOpenState = (open: boolean) => {
    setCreateOpen(open)
    if (!open && searchParams.has("create")) {
      replaceParams((params) => params.delete("create"))
    }
  }

  const setView = (nextView: ViewMode) => {
    replaceParams((params) => {
      params.set("view", nextView)
      if (nextView === "board") {
        params.set("sort", "rank")
        params.set("dir", "asc")
      }
    })
  }

  const submitSearch = () => {
    replaceParams((params) => {
      if (searchDraft.trim()) params.set("search", searchDraft.trim())
      else params.delete("search")
    })
  }

  const applyQuickView = (name: "all" | "my" | "unassigned" | "running" | "blocked" | "archived") => {
    replaceParams((params) => {
      for (const key of issueFilterKeys) params.delete(key)
      if (view) params.set("view", view)
      if (name === "my") params.set("assigneeId", BOARD_ASSIGNEE_ID)
      if (name === "unassigned") params.set("assigneeId", "none")
      if (name === "running") params.set("running", "true")
      if (name === "blocked") params.set("blocked", "true")
      if (name === "archived") params.set("archived", "only")
    })
  }

  const clearIssueView = () => {
    replaceParams((params) => {
      for (const key of issueFilterKeys) params.delete(key)
      params.set("view", view)
    })
  }

  const runIssueAction = async (
    successMessage: string,
    action: () => Promise<void>,
    options: { showSuccess?: boolean } = {}
  ) => {
    try {
      await action()
      if (options.showSuccess !== false) setNotice({ tone: "success", message: successMessage })
    } catch (error) {
      setNotice({
        tone: "error",
        message: error instanceof Error ? error.message : "Issue action failed",
      })
    }
  }

  const onPatch = async (id: string, patch: Partial<Issue>) => {
    await runIssueAction(
      "Issue updated",
      async () => {
        await updateMutation.mutate({ id, patch })
        refresh()
        if (patch.labels) refreshLabels()
      },
      { showSuccess: false }
    )
  }

  const onBulkUpdate = async (input: Omit<Parameters<typeof api.issues.bulkUpdate>[0], "issueIds">) => {
    if (selectedIds.size === 0) return
    const count = selectedIds.size
    await runIssueAction(`Updated ${count} issue${count === 1 ? "" : "s"}`, async () => {
      await bulkMutation.mutate({ ...input, issueIds: [...selectedIds] })
      refresh()
      if (input.addLabels || input.removeLabels || input.patch?.labels) refreshLabels()
    })
  }

  const onBulkDelete = async () => {
    if (selectedIds.size === 0) return
    if (!confirm(`Delete ${selectedIds.size} selected issue${selectedIds.size === 1 ? "" : "s"}? This cannot be undone.`)) return
    const count = selectedIds.size
    await runIssueAction(`Deleted ${count} issue${count === 1 ? "" : "s"}`, async () => {
      await deleteMutation.mutate([...selectedIds])
      setSelectedIds(new Set())
      refresh()
    })
  }

  const onArchive = async (issue: Issue, archived: boolean) => {
    await runIssueAction(`${issue.identifier} ${archived ? "archived" : "unarchived"}`, async () => {
      await updateMutation.mutate({
        id: issue.id,
        patch: { archivedAt: archived ? new Date().toISOString() : null },
      })
      refresh()
    })
  }

  const onDuplicate = async (issue: Issue) => {
    await runIssueAction(`Duplicated ${issue.identifier}`, async () => {
      await duplicateMutation.mutate(issue.id)
      refresh()
    })
  }

  const onDelete = async (issue: Issue) => {
    if (!confirm(`Delete ${issue.identifier}? This cannot be undone.`)) return
    await runIssueAction(`Deleted ${issue.identifier}`, async () => {
      await deleteMutation.mutate([issue.id])
      setSelectedIds((current) => {
        const next = new Set(current)
        next.delete(issue.id)
        return next
      })
      refresh()
    })
  }

  const onReorder = async (status: IssueStatus, orderedIssueIds: string[]) => {
    await runIssueAction(
      "Issue order updated",
      async () => {
        await reorderMutation.mutate({ status, orderedIssueIds })
        refresh()
      },
      { showSuccess: false }
    )
  }

  const focusIssue = (id: string, index: number) => {
    setSelectedIds(new Set([id]))
    setLastSelectedIndex(index)
  }

  const openIssue = (issue: Issue) => {
    router.push(href(`/issues/${issue.identifier}`))
  }

  const commandTargetIssue =
    inspectedIssue ?? selectedIssues[0] ?? (lastSelectedIndex !== null ? all[lastSelectedIndex] : null)

  const toggleSelect = (id: string, index: number, range: boolean) => {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (range && lastSelectedIndex !== null) {
        const start = Math.min(lastSelectedIndex, index)
        const end = Math.max(lastSelectedIndex, index)
        for (const issue of all.slice(start, end + 1)) next.add(issue.id)
      } else if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
    setLastSelectedIndex(index)
  }

  useKeyboardShortcuts(
    [
      { key: "c", handler: () => setCreateOpenState(true) },
      { key: "k", meta: true, handler: () => setCommandOpen(true) },
      {
        key: "b",
        meta: true,
        handler: (e) => {
          e.preventDefault()
          setView(view === "list" ? "board" : "list")
        },
      },
      {
        key: "/",
        handler: (e) => {
          e.preventDefault()
          searchInputRef.current?.focus()
        },
      },
      { key: "?", shift: true, handler: () => setShortcutsOpen(true) },
      {
        key: "j",
        handler: () => {
          if (all.length === 0) return
          const next = lastSelectedIndex === null ? 0 : Math.min(all.length - 1, lastSelectedIndex + 1)
          setLastSelectedIndex(next)
          setSelectedIds(new Set([all[next].id]))
        },
      },
      {
        key: "k",
        handler: () => {
          if (all.length === 0) return
          const next = lastSelectedIndex === null ? 0 : Math.max(0, lastSelectedIndex - 1)
          setLastSelectedIndex(next)
          setSelectedIds(new Set([all[next].id]))
        },
      },
      {
        key: "x",
        handler: () => {
          if (lastSelectedIndex === null || !all[lastSelectedIndex]) return
          toggleSelect(all[lastSelectedIndex].id, lastSelectedIndex, false)
        },
      },
      {
        key: "Enter",
        handler: () => {
          const target = selectedIssues[0] ?? (lastSelectedIndex !== null ? all[lastSelectedIndex] : null)
          if (target) openIssue(target)
        },
      },
      { key: "Escape", handler: () => setSelectedIds(new Set()) },
      ...Object.keys(NUMBER_TO_STATUS).map((key) => ({
        key,
        handler: () => {
          const status = NUMBER_TO_STATUS[key]
          if (!status) return
          if (selectedIds.size > 0) void onBulkUpdate({ patch: { status } })
        },
      })),
    ],
    !createOpen && !commandOpen && !shortcutsOpen
  )

  return (
    <div className={styles.page}>
      <Flex justify="between" align="start" gap="4" mb="3" wrap="wrap">
        <div>
          <Flex gap="2" align="center">
            <Heading size="6">Issues</Heading>
            {query.running && (
              <Badge color="green" size="1">
                Live agents
              </Badge>
            )}
          </Flex>
          <Text size="2" color="gray">
            Triage, rank, assign, and supervise work across the agent team.
          </Text>
        </div>
        <Flex gap="2" align="center" wrap="wrap">
          <TextField.Root
            ref={searchInputRef}
            placeholder="Search issues..."
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submitSearch()
              if (e.key === "Escape") e.currentTarget.blur()
            }}
            onBlur={submitSearch}
            className={styles.searchInput}
          >
            <TextField.Slot><Search size={14} /></TextField.Slot>
          </TextField.Root>
          <SegmentedControl.Root value={view} onValueChange={(value) => setView(value as ViewMode)}>
            <SegmentedControl.Item value="list"><List size={14} /> List</SegmentedControl.Item>
            <SegmentedControl.Item value="board"><Columns3 size={14} /> Board</SegmentedControl.Item>
          </SegmentedControl.Root>
          <Button variant="soft" color="gray" onClick={() => setCommandOpen(true)}>
            Cmd K
          </Button>
          <Button onClick={() => setCreateOpenState(true)}>
            <Plus size={14} /> New
          </Button>
        </Flex>
      </Flex>

      <div className={styles.quickViews}>
        <button onClick={() => applyQuickView("all")}>All</button>
        <button onClick={() => applyQuickView("my")}>My issues</button>
        <button onClick={() => applyQuickView("unassigned")}>Unassigned</button>
        <button onClick={() => applyQuickView("running")}><Bot size={13} /> Running</button>
        <button onClick={() => applyQuickView("blocked")}>Blocked</button>
        <button onClick={() => applyQuickView("archived")}><Archive size={13} /> Archived</button>
      </div>

      <FilterBar agents={agents ?? []} projects={projects ?? []} labels={labels ?? []} query={query} />

      {(notice || issuesError) && (
        <div className={`${styles.notice} ${(notice?.tone === "error" || issuesError) ? styles.noticeError : styles.noticeSuccess}`}>
          <Text size="2">{issuesError ? issuesError.message : notice?.message}</Text>
          <button type="button" onClick={() => (issuesError ? refresh() : setNotice(null))}>
            {issuesError ? "Retry" : "Dismiss"}
          </button>
        </div>
      )}

      <BulkActionBar
        selectedIssues={selectedIssues}
        agents={agents ?? []}
        projects={projects ?? []}
        labels={labels ?? []}
        pending={bulkMutation.pending || deleteMutation.pending}
        onBulkUpdate={onBulkUpdate}
        onClear={() => setSelectedIds(new Set())}
        onDelete={onBulkDelete}
      />

      {loading && all.length === 0 ? (
        <SkeletonRows />
      ) : all.length === 0 ? (
        <EmptyState onCreate={() => setCreateOpenState(true)} hasFilters={hasActiveFilters} />
      ) : view === "list" ? (
        <div className={`${styles.workbench} ${inspectedIssue ? styles.workbenchWithInspector : ""}`}>
          <div className={styles.workbenchMain}>
            <IssueListView
              issues={all}
              agents={agents ?? []}
              projects={projects ?? []}
              labels={labels ?? []}
              selectedIds={selectedIds}
              onToggleSelect={toggleSelect}
              onFocusIssue={focusIssue}
              onPatch={(id, patch) => void onPatch(id, patch)}
              onArchive={(issue, archived) => void onArchive(issue, archived)}
              onDuplicate={(issue) => void onDuplicate(issue)}
              onDelete={(issue) => void onDelete(issue)}
            />
          </div>
          {inspectedIssue && (
            <IssueInspectorPanel
              issue={inspectedIssue}
              agents={agents ?? []}
              projects={projects ?? []}
              labels={labels ?? []}
              onPatch={(id, patch) => void onPatch(id, patch)}
              onArchive={(issue, archived) => void onArchive(issue, archived)}
              onDuplicate={(issue) => void onDuplicate(issue)}
              onOpen={openIssue}
            />
          )}
        </div>
      ) : (
        <IssueBoardView issues={all} agents={agents ?? []} blockedBy={blockedBy} onReorder={(status, ids) => void onReorder(status, ids)} />
      )}

      <CreateIssueDialog
        open={createOpen}
        onOpenChange={setCreateOpenState}
        agents={agents ?? []}
        projects={projects ?? []}
        issues={all}
        labelSuggestions={labels ?? []}
        onCreated={() => {
          refresh()
          refreshLabels()
        }}
      />
      <IssueCommandDialog
        open={commandOpen}
        selectedCount={selectedIds.size}
        selectedIssueLabel={commandTargetIssue ? `${commandTargetIssue.identifier} · ${commandTargetIssue.title}` : undefined}
        onOpenChange={setCommandOpen}
        onCreate={() => setCreateOpenState(true)}
        onViewList={() => setView("list")}
        onViewBoard={() => setView("board")}
        onQuickRunning={() => applyQuickView("running")}
        onQuickBlocked={() => applyQuickView("blocked")}
        onQuickArchived={() => applyQuickView("archived")}
        onClearFilters={clearIssueView}
        onOpenSelected={() => {
          if (commandTargetIssue) openIssue(commandTargetIssue)
        }}
        onAssignBoard={() => void onBulkUpdate({ addAssigneeIds: [BOARD_ASSIGNEE_ID] })}
        onMarkSelectedStatus={(status) => void onBulkUpdate({ patch: { status } })}
        onArchiveSelected={() => void onBulkUpdate({ archive: true })}
        onDeleteSelected={() => void onBulkDelete()}
      />
      <KeyboardShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </div>
  )
}

function SkeletonRows() {
  return (
    <div className={styles.skeletonList}>
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className={styles.skeletonRow} />
      ))}
    </div>
  )
}

function EmptyState({ onCreate, hasFilters }: { onCreate: () => void; hasFilters: boolean }) {
  return (
    <Flex direction="column" align="center" gap="3" py="8" className={styles.emptyState}>
      <Text size="2" color="gray">
        {hasFilters ? "No issues match this view." : "No issues yet."}
      </Text>
      <Button onClick={onCreate}>{hasFilters ? "Create issue" : "Create your first issue"}</Button>
    </Flex>
  )
}

type CreateIssueDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  agents: Parameters<typeof IssueAssigneePicker>[0]["agents"]
  projects: Parameters<typeof IssueProjectPicker>[0]["projects"]
  issues: Issue[]
  labelSuggestions: string[]
  onCreated: () => void
}

function CreateIssueDialog({
  open,
  onOpenChange,
  agents,
  projects,
  issues,
  labelSuggestions,
  onCreated,
}: CreateIssueDialogProps) {
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [assigneeIds, setAssigneeIds] = useState<string[]>([])
  const [priority, setPriority] = useState<Priority>("medium")
  const [status, setStatus] = useState<IssueStatus>("backlog")
  const [projectId, setProjectId] = useState<string | null>(null)
  const [parentId, setParentId] = useState<string | null>(null)
  const [draftLabels, setDraftLabels] = useState<string[]>([])
  const [estimate, setEstimate] = useState("")
  const [dueDate, setDueDate] = useState("")
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return
    setTitle("")
    setDescription("")
    setAssigneeIds([])
    setPriority("medium")
    setStatus("backlog")
    setProjectId(null)
    setParentId(null)
    setDraftLabels([])
    setEstimate("")
    setDueDate("")
  }, [open])

  const submit = async () => {
    if (!title.trim()) return
    setSubmitting(true)
    try {
      await api.issues.create({
        title: title.trim(),
        description: description.trim(),
        assigneeIds,
        priority,
        status,
        projectId,
        parentId,
        labels: draftLabels,
        estimate: estimate.trim() ? Number(estimate) : null,
        dueDate: dueDate || null,
      })
      onCreated()
      onOpenChange(false)
    } finally {
      setSubmitting(false)
    }
  }

  const assigneeNames = assigneeIds
    .map((id) => (id === BOARD_ASSIGNEE_ID ? "Board" : agents.find((a) => a.id === id)?.name))
    .filter(Boolean)
    .join(", ")
  const projectName = projectId ? projects.find((p) => p.id === projectId)?.name : null

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className={styles.createDialog}>
        <Dialog.Title>New issue</Dialog.Title>
        <Flex direction="column" gap="3" mt="2">
          <label>
            <Text as="div" size="2" mb="1" weight="medium">Title</Text>
            <TextField.Root autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Issue title" />
          </label>
          <label>
            <Text as="div" size="2" mb="1" weight="medium">Description</Text>
            <TextArea value={description} onChange={(e) => setDescription(e.target.value)} rows={5} placeholder="What should the agent or Board know?" />
          </label>
          <Flex gap="2" wrap="wrap" align="center">
            <IssueStatusPicker value={status} onChange={setStatus}>
              <StatusBadge status={status} type="issue" />
            </IssueStatusPicker>
            <IssuePriorityPicker value={priority} onChange={setPriority}>
              <StatusBadge status={priority} type="priority" />
            </IssuePriorityPicker>
            <IssueAssigneePicker value={assigneeIds} agents={agents} onChange={setAssigneeIds}>
              <span className={styles.createChip}>{assigneeIds.length === 0 ? "+ Assign" : assigneeNames || `${assigneeIds.length} assigned`}</span>
            </IssueAssigneePicker>
            {projects.length > 0 && (
              <IssueProjectPicker value={projectId} projects={projects} onChange={setProjectId}>
                <span className={styles.createChip}>{projectName ? `Project: ${projectName}` : "+ Project"}</span>
              </IssueProjectPicker>
            )}
            <IssueLabelEditor value={draftLabels} suggestions={labelSuggestions} onChange={setDraftLabels}>
              <span className={styles.createChip}>{draftLabels.length === 0 ? "+ Labels" : `Labels: ${draftLabels.length}`}</span>
            </IssueLabelEditor>
          </Flex>
          <Flex gap="2" wrap="wrap">
            <label className={styles.compactField}>
              <Text as="div" size="1" color="gray" mb="1">Estimate</Text>
              <TextField.Root type="number" min="0" value={estimate} onChange={(e) => setEstimate(e.target.value)} placeholder="Points" />
            </label>
            <label className={styles.compactField}>
              <Text as="div" size="1" color="gray" mb="1">Due</Text>
              <TextField.Root type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </label>
            <label className={styles.parentField}>
              <Text as="div" size="1" color="gray" mb="1">Parent</Text>
              <Select.Root value={parentId ?? "none"} onValueChange={(value) => setParentId(value === "none" ? null : value)}>
                <Select.Trigger />
                <Select.Content>
                  <Select.Item value="none">No parent</Select.Item>
                  {issues.map((issue) => (
                    <Select.Item key={issue.id} value={issue.id}>
                      {issue.identifier} · {issue.title}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select.Root>
            </label>
          </Flex>
        </Flex>
        <Flex gap="2" mt="4" justify="end">
          <Dialog.Close>
            <Button variant="soft" color="gray">Cancel</Button>
          </Dialog.Close>
          <Button
            onClick={submit}
            disabled={submitting || !title.trim()}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") void submit()
            }}
          >
            {submitting ? "Creating..." : "Create"}
          </Button>
        </Flex>
      </Dialog.Content>
    </Dialog.Root>
  )
}
