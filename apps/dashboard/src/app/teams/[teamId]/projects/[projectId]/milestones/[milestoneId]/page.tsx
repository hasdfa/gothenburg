"use client"

import { useState } from "react"
import { useParams } from "next/navigation"
import { Flex, Heading, Button, Text, Separator } from "@radix-ui/themes"
import { Plus } from "lucide-react"
import { useTasks } from "@/hooks/use-tasks"
import { useTeams } from "@/hooks/use-teams"
import { useProjects } from "@/hooks/use-projects"
import { useMilestones } from "@/hooks/use-milestones"
import { TaskListView } from "@/components/tasks/TaskListView"
import { TaskBoardView } from "@/components/tasks/TaskBoardView"
import { TaskViewToggle } from "@/components/tasks/TaskViewToggle"
import { TaskFilters } from "@/components/tasks/TaskFilters"
import { TaskDetailPanel } from "@/components/tasks/TaskDetailPanel"
import { TaskCreateModal } from "@/components/tasks/TaskCreateModal"
import { Breadcrumbs } from "@/components/shared/Breadcrumbs"
import { useKeyboardShortcut } from "@/hooks/use-keyboard-shortcut"
import type { TaskFiltersState } from "@/components/tasks/TaskFilters"
import type { Task } from "@gothenburg/protocol"

export default function MilestonePage() {
  const params = useParams<{ teamId: string; projectId: string; milestoneId: string }>()
  const { tasks, isLoading, error, createTask, updateTask } = useTasks(params.milestoneId)
  const { teams } = useTeams()
  const { projects } = useProjects(params.teamId)
  const { milestones } = useMilestones(params.projectId)
  const team = teams?.find(t => t.id === params.teamId)
  const project = projects?.find(p => p.id === params.projectId)
  const milestone = milestones?.find(m => m.id === params.milestoneId)
  const [viewMode, setViewMode] = useState<"list" | "board">("list")
  const [filters, setFilters] = useState<TaskFiltersState>({ status: "all", priority: "all", sortBy: "createdAt", sortDirection: "desc" })
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const selectedTask = selectedTaskId ? tasks.find((t: Task) => t.id === selectedTaskId) ?? null : null
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [createDefaultStatus, setCreateDefaultStatus] = useState<string | undefined>(undefined)

  useKeyboardShortcut("c", (e) => { e.preventDefault(); setCreateModalOpen(true) }, { enabled: !createModalOpen })

  const filteredTasks = tasks.filter((t: Task) => {
    if (filters.status !== "all" && t.status !== filters.status) return false
    if (filters.priority !== "all" && t.priority !== filters.priority) return false
    return true
  })

  const STATUS_ORDER: Record<string, number> = { backlog: 0, todo: 1, in_progress: 2, in_review: 3, done: 4, cancelled: 5 }
  const PRIORITY_ORDER: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3, none: 4 }

  const sortedTasks = [...filteredTasks].sort((a, b) => {
    let cmp = 0
    switch (filters.sortBy) {
      case "status": cmp = (STATUS_ORDER[a.status] ?? 99) - (STATUS_ORDER[b.status] ?? 99); break
      case "priority": cmp = (PRIORITY_ORDER[a.priority] ?? 99) - (PRIORITY_ORDER[b.priority] ?? 99); break
      case "title": cmp = a.title.localeCompare(b.title); break
      case "createdAt": cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(); break
    }
    return filters.sortDirection === "desc" ? -cmp : cmp
  })

  return (
    <Flex direction="column" style={{ height: "100%" }}>
      {/* Header */}
      <Flex align="center" justify="between" px="5" py="3">
        <Flex direction="column">
          <Breadcrumbs items={[
            { label: team?.name ?? "Team", href: `/teams/${params.teamId}` },
            { label: project?.name ?? "Project", href: `/teams/${params.teamId}/projects/${params.projectId}` },
            { label: milestone?.name ?? "Milestone" },
          ]} />
          <Heading size="5">Tasks</Heading>
        </Flex>
        <Flex align="center" gap="3">
          <TaskViewToggle value={viewMode} onChange={setViewMode} />
          <Button size="2" variant="solid" onClick={() => setCreateModalOpen(true)}>
            <Plus size={14} />
            New Task
          </Button>
        </Flex>
      </Flex>

      {/* Filters */}
      <Flex px="5" pb="2">
        <TaskFilters filters={filters} onChange={setFilters} />
      </Flex>

      <Separator size="4" />

      {/* Content */}
      <Flex style={{ flex: 1, overflow: "auto" }}>
        {error ? (
          <Flex align="center" justify="center" style={{ flex: 1 }}>
            <Text color="red" size="2">Failed to load tasks. Please try again.</Text>
          </Flex>
        ) : isLoading ? (
          <Flex align="center" justify="center" style={{ flex: 1 }}>
            <Text color="gray">Loading tasks...</Text>
          </Flex>
        ) : viewMode === "list" ? (
          <TaskListView tasks={sortedTasks} onTaskClick={(task) => setSelectedTaskId(task.id)} selectedTaskId={selectedTaskId} />
        ) : (
          <TaskBoardView
            tasks={sortedTasks}
            onTaskClick={(task) => setSelectedTaskId(task.id)}
            onStatusChange={(taskId, newStatus) => updateTask(taskId, { status: newStatus as any })}
            onAddTask={(status) => {
              setCreateDefaultStatus(status)
              setCreateModalOpen(true)
            }}
          />
        )}
      </Flex>

      {selectedTask && (
        <TaskDetailPanel
          task={selectedTask}
          onClose={() => setSelectedTaskId(null)}
          onUpdate={updateTask}
        />
      )}

      <TaskCreateModal
        open={createModalOpen}
        onOpenChange={(open) => {
          setCreateModalOpen(open)
          if (!open) setCreateDefaultStatus(undefined)
        }}
        defaultStatus={createDefaultStatus}
        onSubmit={({ title, description, status, priority }) =>
          createTask(title, { description, status, priority })
        }
      />
    </Flex>
  )
}
