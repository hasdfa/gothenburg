"use client"

import { useEffect, useState } from "react"
import { Card, Flex, Text } from "@radix-ui/themes"
import { TaskPriorityBadge } from "./TaskPriorityBadge"
import type { Task, Session } from "@gothenburg/protocol"
import { useDraggable } from "@dnd-kit/core"

function formatElapsed(ms: number): string {
  const secs = Math.floor(ms / 1000)
  const mins = Math.floor(secs / 60)
  return `${mins}:${String(secs % 60).padStart(2, "0")}`
}

interface TaskCardProps {
  task: Task
  activeSession?: Session
  onClick?: () => void
  isDragOverlay?: boolean
}

export function TaskCard({ task, activeSession, onClick, isDragOverlay }: TaskCardProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: task.id,
  })

  // Live elapsed time for active session
  const sessionStatus = activeSession?.status
  const sessionStartedAt = activeSession?.startedAt
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    if (sessionStatus !== "running" || !sessionStartedAt) {
      setElapsed(0)
      return
    }
    const startTime = new Date(sessionStartedAt as any).getTime()
    const update = () => setElapsed(Date.now() - startTime)
    update()
    const interval = setInterval(update, 1000)
    return () => clearInterval(interval)
  }, [sessionStatus, sessionStartedAt])

  const style: React.CSSProperties = {
    cursor: isDragOverlay ? "grabbing" : "pointer",
    opacity: isDragging ? 0.4 : 1,
    ...(transform ? {
      transform: `translate(${transform.x}px, ${transform.y}px)`,
    } : {}),
  }

  return (
    <Card
      ref={isDragOverlay ? undefined : setNodeRef}
      size="1"
      className="task-card"
      style={style}
      {...(isDragOverlay ? {} : { ...listeners, ...attributes })}
      onClick={isDragging ? undefined : onClick}
      role="button"
      tabIndex={0}
    >
      <Flex direction="column" gap="2" p="1">
        <Text size="2" weight="medium">
          {task.title}
        </Text>
        <Flex align="center" justify="between">
          <TaskPriorityBadge priority={task.priority} />
          <Text size="1" color="gray">
            {new Date(task.createdAt as any).toLocaleDateString()}
          </Text>
        </Flex>
        {activeSession && (
          <Flex direction="column" gap="1" pt="2"
            style={{ borderTop: "1px solid var(--gray-a3)" }}>
            <Flex align="center" gap="1">
              <div
                className={activeSession.status === "running" ? "session-running-indicator" : undefined}
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  background: activeSession.status === "running" ? "var(--blue-9)" : "var(--gray-8)",
                }}
              />
              <Text size="1" color={activeSession.status === "running" ? "blue" : "gray"}>
                {activeSession.status === "running" ? "Running" : activeSession.status}
              </Text>
              {activeSession.status === "running" && (
                <Text size="1" color="gray" style={{ marginLeft: "auto" }}>
                  {formatElapsed(elapsed)}
                </Text>
              )}
            </Flex>
            <Text size="1" color="gray" style={{ fontFamily: "monospace" }}>
              {activeSession.id.slice(0, 16)}…
            </Text>
          </Flex>
        )}
      </Flex>
    </Card>
  )
}
