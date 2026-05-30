"use client"

import { useMemo } from "react"
import { useRouter, useSearchParams, usePathname } from "next/navigation"
import {
  DropdownMenu,
  Button,
  Flex,
  Badge,
} from "@radix-ui/themes"
import {
  BOARD_ASSIGNEE_ID,
  type Agent,
  type IssueStatus,
  type IssueSortField,
  type Priority,
  type Project,
  type SortDirection,
} from "@gothenburg/protocol"
import type { IssueListQuery } from "../../lib/api"
import {
  ISSUE_STATUSES,
  STATUS_LABEL,
  PRIORITIES,
  PRIORITY_LABEL,
} from "../common/issueEnums"
import styles from "./FilterBar.module.css"

const SORT_OPTIONS: Array<{
  value: `${IssueSortField}-${SortDirection}`
  label: string
  sort: IssueSortField
  dir: SortDirection
}> = [
  { value: "created-desc", label: "Created (newest)", sort: "created", dir: "desc" },
  { value: "created-asc", label: "Created (oldest)", sort: "created", dir: "asc" },
  { value: "updated-desc", label: "Updated (recent)", sort: "updated", dir: "desc" },
  { value: "priority-asc", label: "Priority (high → low)", sort: "priority", dir: "asc" },
  { value: "identifier-asc", label: "Identifier (A→Z)", sort: "identifier", dir: "asc" },
  { value: "rank-asc", label: "Manual rank", sort: "rank", dir: "asc" },
  { value: "dueDate-asc", label: "Due date", sort: "dueDate", dir: "asc" },
]

const isIssueStatus = (s: string): s is IssueStatus =>
  (ISSUE_STATUSES as ReadonlyArray<string>).includes(s)
const isPriority = (p: string): p is Priority =>
  (PRIORITIES as ReadonlyArray<string>).includes(p)

export function parseQueryFromSearchParams(params: URLSearchParams): IssueListQuery {
  const status = params.getAll("status").filter(isIssueStatus)
  const priority = params.getAll("priority").filter(isPriority)
  const sortRaw = params.get("sort")
  const sort: IssueSortField | undefined =
    sortRaw === "rank" ||
    sortRaw === "created" ||
    sortRaw === "updated" ||
    sortRaw === "priority" ||
    sortRaw === "identifier" ||
    sortRaw === "dueDate"
      ? sortRaw
      : undefined
  const dirRaw = params.get("dir")
  const dir: SortDirection | undefined = dirRaw === "asc" || dirRaw === "desc" ? dirRaw : undefined
  return {
    status: status.length > 0 ? status : undefined,
    priority: priority.length > 0 ? priority : undefined,
    assigneeId: params.get("assigneeId") ?? undefined,
    projectId: (params.get("projectId") ?? undefined) as IssueListQuery["projectId"],
    label: params.get("label") ?? undefined,
    search: params.get("search") ?? undefined,
    sort,
    dir,
    archived: (params.get("archived") ?? undefined) as IssueListQuery["archived"],
    blocked: params.get("blocked") === "true" ? true : undefined,
    running: params.get("running") === "true" ? true : undefined,
    due: (params.get("due") ?? undefined) as IssueListQuery["due"],
  }
}

const assigneeButtonLabel = (
  query: IssueListQuery,
  agents: Agent[]
): string => {
  if (!query.assigneeId) return "Assignee"
  if (query.assigneeId === BOARD_ASSIGNEE_ID) return "Assignee · Board"
  const agent = agents.find((a) => a.id === query.assigneeId)
  return `Assignee · ${agent?.name ?? "Unknown"}`
}

type Props = {
  agents: Agent[]
  projects: Project[]
  labels: string[]
  query: IssueListQuery
}

export function FilterBar({ agents, projects, labels, query }: Props) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const setParam = (mutate: (params: URLSearchParams) => void) => {
    const next = new URLSearchParams(searchParams.toString())
    mutate(next)
    const qs = next.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }

  const toggleMultiParam = (key: string, value: string) => {
    setParam((p) => {
      const current = p.getAll(key)
      p.delete(key)
      if (current.includes(value)) {
        for (const v of current) if (v !== value) p.append(key, v)
      } else {
        for (const v of current) p.append(key, v)
        p.append(key, value)
      }
    })
  }

  const setSingleParam = (key: string, value: string | null) => {
    setParam((p) => {
      if (value === null) p.delete(key)
      else p.set(key, value)
    })
  }

  // Preserves the search box value while clearing the rest of the filter set.
  const clearAll = () => {
    setParam((p) => {
      const search = p.get("search")
      for (const k of ["status", "priority", "assigneeId", "projectId", "label", "sort", "dir", "archived", "blocked", "running", "due"]) {
        p.delete(k)
      }
      if (search) p.set("search", search)
    })
  }

  const activeStatus = useMemo(() => new Set(query.status ?? []), [query.status])
  const activePriority = useMemo(() => new Set(query.priority ?? []), [query.priority])

  const sortValue: string = query.sort ? `${query.sort}-${query.dir ?? "desc"}` : "created-desc"
  const setSort = (value: string) => {
    const opt = SORT_OPTIONS.find((o) => o.value === value)
    if (!opt) return
    setParam((p) => {
      // Default sort lives in the URL as nothing — keeps shareable links clean.
      if (opt.sort === "created" && opt.dir === "desc") {
        p.delete("sort")
        p.delete("dir")
      } else {
        p.set("sort", opt.sort)
        p.set("dir", opt.dir)
      }
    })
  }

  const project = query.projectId && query.projectId !== "none"
    ? projects.find((p) => p.id === query.projectId)
    : null

  const hasFilters =
    activeStatus.size > 0 ||
    activePriority.size > 0 ||
    Boolean(query.assigneeId) ||
    Boolean(query.projectId) ||
    Boolean(query.label) ||
    Boolean(query.archived && query.archived !== "exclude") ||
    Boolean(query.blocked) ||
    Boolean(query.running) ||
    Boolean(query.due)

  return (
    <div className={styles.bar}>
      <Flex gap="2" align="center" wrap="wrap">
        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            <Button variant="soft" size="1" color={activeStatus.size > 0 ? "iris" : "gray"}>
              Status {activeStatus.size > 0 && `· ${activeStatus.size}`}
              <DropdownMenu.TriggerIcon />
            </Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content>
            {ISSUE_STATUSES.map((s) => (
              <DropdownMenu.CheckboxItem
                key={s}
                checked={activeStatus.has(s)}
                onSelect={(e) => {
                  e.preventDefault()
                  toggleMultiParam("status", s)
                }}
              >
                {STATUS_LABEL[s]}
              </DropdownMenu.CheckboxItem>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Root>

        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            <Button variant="soft" size="1" color={activePriority.size > 0 ? "iris" : "gray"}>
              Priority {activePriority.size > 0 && `· ${activePriority.size}`}
              <DropdownMenu.TriggerIcon />
            </Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content>
            {PRIORITIES.map((p) => (
              <DropdownMenu.CheckboxItem
                key={p}
                checked={activePriority.has(p)}
                onSelect={(e) => {
                  e.preventDefault()
                  toggleMultiParam("priority", p)
                }}
              >
                {PRIORITY_LABEL[p]}
              </DropdownMenu.CheckboxItem>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Root>

        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            <Button variant="soft" size="1" color={query.assigneeId ? "iris" : "gray"}>
              {assigneeButtonLabel(query, agents)}
              <DropdownMenu.TriggerIcon />
            </Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content>
            <DropdownMenu.Item
              onSelect={(e) => {
                e.preventDefault()
                setSingleParam("assigneeId", null)
              }}
            >
              Anyone
              {!query.assigneeId && <span className={styles.menuCheck}>✓</span>}
            </DropdownMenu.Item>
            <DropdownMenu.Separator />
            <DropdownMenu.Item
              onSelect={(e) => {
                e.preventDefault()
                setSingleParam("assigneeId", BOARD_ASSIGNEE_ID)
              }}
            >
              Board
              {query.assigneeId === BOARD_ASSIGNEE_ID && (
                <span className={styles.menuCheck}>✓</span>
              )}
            </DropdownMenu.Item>
            {agents.map((a) => (
              <DropdownMenu.Item
                key={a.id}
                onSelect={(e) => {
                  e.preventDefault()
                  setSingleParam("assigneeId", a.id)
                }}
              >
                {a.name}
                {query.assigneeId === a.id && <span className={styles.menuCheck}>✓</span>}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Root>

        {projects.length > 0 && (
          <DropdownMenu.Root>
            <DropdownMenu.Trigger>
              <Button variant="soft" size="1" color={query.projectId ? "iris" : "gray"}>
                Project{project ? ` · ${project.name}` : query.projectId === "none" ? " · None" : ""}
                <DropdownMenu.TriggerIcon />
              </Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content>
              <DropdownMenu.Item onSelect={(e) => { e.preventDefault(); setSingleParam("projectId", null) }}>
                Any project
              </DropdownMenu.Item>
              <DropdownMenu.Item onSelect={(e) => { e.preventDefault(); setSingleParam("projectId", "none") }}>
                No project
              </DropdownMenu.Item>
              <DropdownMenu.Separator />
              {projects.map((p) => (
                <DropdownMenu.Item
                  key={p.id}
                  onSelect={(e) => { e.preventDefault(); setSingleParam("projectId", p.id) }}
                >
                  {p.name}
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        )}

        {labels.length > 0 && (
          <DropdownMenu.Root>
            <DropdownMenu.Trigger>
              <Button variant="soft" size="1" color={query.label ? "iris" : "gray"}>
                Label{query.label ? ` · ${query.label}` : ""}
                <DropdownMenu.TriggerIcon />
              </Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content>
              <DropdownMenu.Item onSelect={(e) => { e.preventDefault(); setSingleParam("label", null) }}>
                Any label
              </DropdownMenu.Item>
              <DropdownMenu.Separator />
              {labels.map((l) => (
                <DropdownMenu.Item
                  key={l}
                  onSelect={(e) => { e.preventDefault(); setSingleParam("label", l) }}
                >
                  {l}
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        )}

        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            <Button variant="soft" size="1" color={query.due ? "iris" : "gray"}>
              Due{query.due ? ` · ${query.due}` : ""}
              <DropdownMenu.TriggerIcon />
            </Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content>
            <DropdownMenu.Item onSelect={(e) => { e.preventDefault(); setSingleParam("due", null) }}>
              Any due date
            </DropdownMenu.Item>
            <DropdownMenu.Item onSelect={(e) => { e.preventDefault(); setSingleParam("due", "overdue") }}>
              Overdue
            </DropdownMenu.Item>
            <DropdownMenu.Item onSelect={(e) => { e.preventDefault(); setSingleParam("due", "soon") }}>
              Due soon
            </DropdownMenu.Item>
            <DropdownMenu.Item onSelect={(e) => { e.preventDefault(); setSingleParam("due", "none") }}>
              No due date
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Root>

        <div style={{ flex: 1 }} />

        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            <Button variant="ghost" size="1" color="gray">
              Sort: {SORT_OPTIONS.find((o) => o.value === sortValue)?.label ?? "Created (newest)"}
              <DropdownMenu.TriggerIcon />
            </Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content>
            {SORT_OPTIONS.map((o) => (
              <DropdownMenu.Item key={o.value} onSelect={(e) => { e.preventDefault(); setSort(o.value) }}>
                {o.label}
                {o.value === sortValue && <span className={styles.menuCheck}>✓</span>}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Root>
      </Flex>

      {hasFilters && (
        <Flex gap="1" align="center" wrap="wrap" mt="2">
          {[...activeStatus].map((s) => (
            <FilterChip key={`status-${s}`} onRemove={() => toggleMultiParam("status", s)}>
              Status: {STATUS_LABEL[s]}
            </FilterChip>
          ))}
          {[...activePriority].map((p) => (
            <FilterChip key={`priority-${p}`} onRemove={() => toggleMultiParam("priority", p)}>
              Priority: {PRIORITY_LABEL[p]}
            </FilterChip>
          ))}
          {query.assigneeId && (
            <FilterChip onRemove={() => setSingleParam("assigneeId", null)}>
              Assignee: {assigneeButtonLabel(query, agents).replace("Assignee · ", "")}
            </FilterChip>
          )}
          {query.projectId && (
            <FilterChip onRemove={() => setSingleParam("projectId", null)}>
              Project: {project?.name ?? "None"}
            </FilterChip>
          )}
          {query.label && (
            <FilterChip onRemove={() => setSingleParam("label", null)}>
              Label: {query.label}
            </FilterChip>
          )}
          {query.due && (
            <FilterChip onRemove={() => setSingleParam("due", null)}>
              Due: {query.due}
            </FilterChip>
          )}
          {query.running && (
            <FilterChip onRemove={() => setSingleParam("running", null)}>
              Running
            </FilterChip>
          )}
          {query.blocked && (
            <FilterChip onRemove={() => setSingleParam("blocked", null)}>
              Blocked
            </FilterChip>
          )}
          {query.archived && query.archived !== "exclude" && (
            <FilterChip onRemove={() => setSingleParam("archived", null)}>
              Archived: {query.archived}
            </FilterChip>
          )}
          <Button variant="ghost" size="1" color="gray" onClick={clearAll}>
            Clear
          </Button>
        </Flex>
      )}
    </div>
  )
}

function FilterChip({ onRemove, children }: { onRemove: () => void; children: React.ReactNode }) {
  return (
    <Badge size="1" variant="soft" className={styles.chip} onClick={onRemove}>
      {children} <span className={styles.chipRemove}>✕</span>
    </Badge>
  )
}
