"use client"

import { useState, useEffect } from "react"
import { Box, Flex, Text, TextArea, Select, IconButton, Separator, Spinner } from "@radix-ui/themes"
import { X } from "lucide-react"
import { TASK_STATUSES, TASK_PRIORITIES } from "@/lib/constants"
import { formatRelativeTime } from "@/lib/format-date"
import { useToast } from "@/hooks/use-toast"
import { useKeyboardShortcut } from "@/hooks/use-keyboard-shortcut"
import type { Task } from "@gothenburg/protocol"

const STATUSES = TASK_STATUSES.map((s) => ({ value: s.value, label: s.label }))
const PRIORITIES = TASK_PRIORITIES.map((p) => ({ value: p.value, label: p.label }))

interface TaskDetailPanelProps {
  task: Task
  onClose: () => void
  onUpdate: (taskId: string, updates: Record<string, unknown>) => Promise<unknown>
}

export function TaskDetailPanel({ task, onClose, onUpdate }: TaskDetailPanelProps) {
  const [title, setTitle] = useState(task.title)
  const [description, setDescription] = useState(task.description ?? "")
  const [savingField, setSavingField] = useState<string | null>(null)
  const { toast } = useToast()

  // Reset local state when task changes
  useEffect(() => {
    setTitle(task.title)
    setDescription(task.description ?? "")
  }, [task.id, task.title, task.description])

  // Close on Escape key
  useKeyboardShortcut("Escape", onClose)

  const handleFieldUpdate = async (field: string, updates: Record<string, unknown>) => {
    setSavingField(field)
    try {
      await onUpdate(task.id, updates)
      toast("Changes saved", "success")
    } catch {
      toast("Failed to save", "error")
    } finally {
      setSavingField(null)
    }
  }

  const handleTitleBlur = () => {
    if (!title.trim()) {
      setTitle(task.title) // revert to server value
      return
    }
    if (title !== task.title) {
      handleFieldUpdate("title", { title })
    }
  }

  const handleDescriptionBlur = () => {
    if (description !== (task.description ?? "")) {
      handleFieldUpdate("description", { description })
    }
  }

  return (
    <Box className="task-detail-panel" role="complementary" aria-label="Task detail">
      {/* Header */}
      <Flex align="center" justify="between" px="4" py="3" style={{ borderBottom: "1px solid var(--gray-a3)" }}>
        <Text size="2" color="gray">Task Detail</Text>
        <IconButton variant="ghost" size="1" onClick={onClose} aria-label="Close panel">
          <X size={16} />
        </IconButton>
      </Flex>

      {/* Content */}
      <Flex direction="column" gap="4" p="4" style={{ overflow: "auto", flex: 1 }}>
        {/* Title - editable input */}
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={handleTitleBlur}
          className="task-detail-title"
          placeholder="Task title"
          aria-label="Task title"
        />
        <Flex gap="3" mt="1">
          <Text size="1" color="gray">Created {formatRelativeTime(task.createdAt)}</Text>
          {new Date(task.updatedAt as unknown as string).getTime() !== new Date(task.createdAt as unknown as string).getTime() && (
            <Text size="1" color="gray">&middot; Updated {formatRelativeTime(task.updatedAt)}</Text>
          )}
        </Flex>

        {/* Properties */}
        <Flex direction="column" gap="3">
          <Flex align="center" gap="3">
            <Text size="2" color="gray" style={{ width: 80 }}>Status</Text>
            <Select.Root value={task.status} onValueChange={(v) => handleFieldUpdate("status", { status: v })}>
              <Select.Trigger variant="ghost" />
              <Select.Content>
                {STATUSES.map((s) => (
                  <Select.Item key={s.value} value={s.value}>{s.label}</Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
            {savingField === "status" && <Spinner size="1" />}
          </Flex>

          <Flex align="center" gap="3">
            <Text size="2" color="gray" style={{ width: 80 }}>Priority</Text>
            <Select.Root value={task.priority} onValueChange={(v) => handleFieldUpdate("priority", { priority: v })}>
              <Select.Trigger variant="ghost" />
              <Select.Content>
                {PRIORITIES.map((p) => (
                  <Select.Item key={p.value} value={p.value}>{p.label}</Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
            {savingField === "priority" && <Spinner size="1" />}
          </Flex>
        </Flex>

        <Separator size="4" />

        {/* Description */}
        <Flex direction="column" gap="2">
          <Flex align="center" gap="2">
            <Text size="2" weight="medium">Description</Text>
            {savingField === "description" && <Spinner size="1" />}
          </Flex>
          <TextArea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onBlur={handleDescriptionBlur}
            placeholder="Add a description..."
            className="task-detail-description"
            style={{ resize: "vertical", minHeight: 100, maxHeight: 400 }}
          />
          <Text size="1" color="gray">Plain text</Text>
        </Flex>

        <Separator size="4" />

        {/* Agents section - collapsed when empty */}
        <Flex align="center" justify="between" py="2">
          <Flex align="center" gap="2">
            <Text size="2" weight="medium">Agents</Text>
            <Text size="1" color="gray">&middot;</Text>
            <Text size="1" color="gray" style={{ cursor: "pointer" }}>
              + Assign
            </Text>
          </Flex>
        </Flex>
      </Flex>
    </Box>
  )
}
