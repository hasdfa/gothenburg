"use client"

import { useState } from "react"
import { Flex, Text } from "@radix-ui/themes"
import type { Task, Session } from "@gothenburg/protocol"
import {
  DndContext,
  DragOverlay,
  closestCorners,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragStartEvent,
  type DragEndEvent,
} from "@dnd-kit/core"
import { TASK_STATUSES } from "@/lib/constants"
import { KanbanColumn } from "@/components/shared/KanbanColumn"
import { TaskCard } from "./TaskCard"

const COLUMNS = TASK_STATUSES.filter((s) => s.value !== "cancelled")

interface TaskBoardViewProps {
  tasks: Task[]
  activeSessionsByTask?: Map<string, Session>
  onTaskClick?: (task: Task) => void
  onStatusChange?: (taskId: string, newStatus: string) => Promise<unknown>
  onStartSession?: (taskId: string) => Promise<unknown>
  onAddTask?: (status: string) => void
}

export function TaskBoardView({
  tasks,
  activeSessionsByTask,
  onTaskClick,
  onStatusChange,
  onStartSession,
  onAddTask,
}: TaskBoardViewProps) {
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null)
  const activeTask = tasks.find((t) => t.id === activeTaskId)

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    }),
    useSensor(KeyboardSensor)
  )

  const handleDragStart = (event: DragStartEvent) => {
    setActiveTaskId(event.active.id as string)
  }

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event
    setActiveTaskId(null)

    if (!over) return

    const taskId = active.id as string
    const newStatus = over.id as string
    const task = tasks.find((t) => t.id === taskId)

    if (task && task.status !== newStatus) {
      await onStatusChange?.(taskId, newStatus)

      // Trigger session creation when dragged to "in_progress"
      // Guard: only if no active session already exists for this task
      if (
        newStatus === "in_progress" &&
        onStartSession &&
        !activeSessionsByTask?.has(taskId)
      ) {
        await onStartSession(taskId)
      }
    }
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <Flex
        gap="3"
        style={{
          height: "calc(100vh - 160px)",
          overflowX: "auto",
          padding: "0 4px",
        }}
      >
        {COLUMNS.map((col) => {
          const columnTasks = tasks.filter((t) => t.status === col.value)
          return (
            <KanbanColumn
              key={col.value}
              status={col.value}
              title={col.label}
              count={columnTasks.length}
              color={col.color}
              onAddTask={onAddTask ? () => onAddTask(col.value) : undefined}
            >
              {columnTasks.length === 0 ? (
                <Flex align="center" justify="center" style={{ minHeight: 80 }}>
                  <Text size="1" color="gray">No tasks</Text>
                </Flex>
              ) : (
                columnTasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    activeSession={activeSessionsByTask?.get(task.id)}
                    onClick={() => onTaskClick?.(task)}
                  />
                ))
              )}
            </KanbanColumn>
          )
        })}
      </Flex>

      <DragOverlay>
        {activeTask ? (
          <div className="drag-overlay">
            <TaskCard task={activeTask} activeSession={activeSessionsByTask?.get(activeTask.id)} isDragOverlay />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}
