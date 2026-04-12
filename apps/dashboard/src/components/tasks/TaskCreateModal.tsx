"use client"

import { useState } from "react"
import { Dialog, Flex, Text, TextField, TextArea, Select, Button } from "@radix-ui/themes"
import { TASK_STATUSES, TASK_PRIORITIES } from "@/lib/constants"

interface TaskCreateModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultStatus?: string
  onSubmit: (data: { title: string; description?: string; status?: string; priority?: string }) => Promise<unknown>
}

export function TaskCreateModal({ open, onOpenChange, defaultStatus, onSubmit }: TaskCreateModalProps) {
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [status, setStatus] = useState(defaultStatus ?? "backlog")
  const [priority, setPriority] = useState("none")
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async () => {
    if (!title.trim()) return
    setSubmitting(true)
    try {
      await onSubmit({ title, description: description || undefined, status, priority })
      setTitle("")
      setDescription("")
      setStatus("backlog")
      setPriority("none")
      onOpenChange(false)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Content maxWidth="480px">
        <Dialog.Title>New Task</Dialog.Title>
        <Flex direction="column" gap="3" mt="3">
          <label>
            <Text size="2" weight="medium" mb="1">Title</Text>
            <TextField.Root
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Task title"
              autoFocus
            />
          </label>
          <label>
            <Text size="2" weight="medium" mb="1">Description</Text>
            <TextArea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description"
            />
          </label>
          <Flex gap="3">
            <Flex direction="column" gap="1" style={{ flex: 1 }}>
              <Text size="2" weight="medium">Status</Text>
              <Select.Root value={status} onValueChange={setStatus}>
                <Select.Trigger />
                <Select.Content>
                  {TASK_STATUSES.map((s) => (
                    <Select.Item key={s.value} value={s.value}>{s.label}</Select.Item>
                  ))}
                </Select.Content>
              </Select.Root>
            </Flex>
            <Flex direction="column" gap="1" style={{ flex: 1 }}>
              <Text size="2" weight="medium">Priority</Text>
              <Select.Root value={priority} onValueChange={setPriority}>
                <Select.Trigger />
                <Select.Content>
                  {TASK_PRIORITIES.map((p) => (
                    <Select.Item key={p.value} value={p.value}>{p.label}</Select.Item>
                  ))}
                </Select.Content>
              </Select.Root>
            </Flex>
          </Flex>
        </Flex>
        <Flex gap="3" mt="4" justify="end">
          <Dialog.Close>
            <Button variant="soft" color="gray">Cancel</Button>
          </Dialog.Close>
          <Button onClick={handleSubmit} disabled={!title.trim() || submitting}>
            {submitting ? "Creating..." : "Create Task"}
          </Button>
        </Flex>
      </Dialog.Content>
    </Dialog.Root>
  )
}
