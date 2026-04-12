"use client"

import { Flex, Select, IconButton } from "@radix-ui/themes"
import { ArrowUp, ArrowDown } from "lucide-react"
import { TASK_STATUSES, TASK_PRIORITIES } from "@/lib/constants"

const STATUSES = [
  { value: "all", label: "All Statuses" },
  ...TASK_STATUSES.map((s) => ({ value: s.value, label: s.label })),
]

const PRIORITIES = [
  { value: "all", label: "All Priorities" },
  ...TASK_PRIORITIES.map((p) => ({ value: p.value, label: p.label })),
]

const SORT_OPTIONS = [
  { value: "createdAt", label: "Date Created" },
  { value: "status", label: "Status" },
  { value: "priority", label: "Priority" },
  { value: "title", label: "Name" },
]

export interface TaskFiltersState {
  status: string
  priority: string
  sortBy: "status" | "priority" | "title" | "createdAt"
  sortDirection: "asc" | "desc"
}

export function TaskFilters({ filters, onChange }: { filters: TaskFiltersState; onChange: (f: TaskFiltersState) => void }) {
  return (
    <Flex gap="2" align="center">
      <Select.Root value={filters.status} onValueChange={(v) => onChange({ ...filters, status: v })}>
        <Select.Trigger variant="ghost" />
        <Select.Content>
          {STATUSES.map((s) => <Select.Item key={s.value} value={s.value}>{s.label}</Select.Item>)}
        </Select.Content>
      </Select.Root>
      <Select.Root value={filters.priority} onValueChange={(v) => onChange({ ...filters, priority: v })}>
        <Select.Trigger variant="ghost" />
        <Select.Content>
          {PRIORITIES.map((p) => <Select.Item key={p.value} value={p.value}>{p.label}</Select.Item>)}
        </Select.Content>
      </Select.Root>
      <Select.Root value={filters.sortBy} onValueChange={(v) => onChange({ ...filters, sortBy: v as TaskFiltersState["sortBy"] })}>
        <Select.Trigger variant="ghost" />
        <Select.Content>
          {SORT_OPTIONS.map((s) => <Select.Item key={s.value} value={s.value}>{s.label}</Select.Item>)}
        </Select.Content>
      </Select.Root>
      <IconButton
        size="1"
        variant="ghost"
        color="gray"
        onClick={() => onChange({ ...filters, sortDirection: filters.sortDirection === "asc" ? "desc" : "asc" })}
        aria-label={filters.sortDirection === "asc" ? "Sort ascending" : "Sort descending"}
      >
        {filters.sortDirection === "asc" ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
      </IconButton>
    </Flex>
  )
}
