"use client"

import { Flex, Text, ScrollArea, Button } from "@radix-ui/themes"
import { useDroppable } from "@dnd-kit/core"
import { Plus } from "lucide-react"

interface KanbanColumnProps {
  status: string
  title: string
  count: number
  color: string
  children: React.ReactNode
  onAddTask?: () => void
}

export function KanbanColumn({ status, title, count, color, children, onAddTask }: KanbanColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: status })

  return (
    <Flex
      ref={setNodeRef}
      direction="column"
      data-drag-over={isOver || undefined}
      className="kanban-column"
      style={{
        flex: "1 1 0",
        minWidth: 180,
        height: "100%",
        background: isOver ? "var(--iris-a2)" : "var(--gray-a2)",
        borderRadius: "var(--radius-3)",
        transition: "background 150ms ease-out",
      }}
    >
      {/* Header */}
      <Flex align="center" gap="2" px="3" py="2">
        <div
          style={{
            width: 8,
            height: 8,
            borderRadius: "50%",
            background: color,
            flexShrink: 0,
          }}
        />
        <Text size="2" weight="medium">{title}</Text>
        <Text size="1" color="gray">{count}</Text>
      </Flex>

      {/* Scrollable card area */}
      <ScrollArea style={{ flex: 1 }}>
        <Flex direction="column" gap="2" px="2" pb="2" style={{ minHeight: 100 }}>
          {children}
        </Flex>
      </ScrollArea>

      {/* Add task button */}
      {onAddTask && (
        <Flex px="2" py="2" style={{ borderTop: "1px solid var(--gray-a3)" }}>
          <Button
            variant="ghost"
            size="1"
            color="gray"
            style={{ width: "100%", justifyContent: "flex-start" }}
            onClick={onAddTask}
          >
            <Plus size={12} />
            <Text size="1">Add task</Text>
          </Button>
        </Flex>
      )}
    </Flex>
  )
}
