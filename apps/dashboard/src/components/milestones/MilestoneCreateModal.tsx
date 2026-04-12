"use client"

import { useState, useEffect } from "react"
import { Dialog, Flex, Text, TextField, TextArea, Button } from "@radix-ui/themes"

interface MilestoneCreateModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (data: { name: string; description?: string }) => Promise<unknown>
}

export function MilestoneCreateModal({ open, onOpenChange, onSubmit }: MilestoneCreateModalProps) {
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [nameError, setNameError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) {
      setName("")
      setDescription("")
      setNameError(null)
    }
  }, [open])

  const handleSubmit = async () => {
    if (!name.trim()) {
      setNameError("Name is required")
      return
    }
    setIsSubmitting(true)
    try {
      await onSubmit({
        name: name.trim(),
        description: description.trim() || undefined,
      })
      setName("")
      setDescription("")
      onOpenChange(false)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Content maxWidth="500px">
        <Dialog.Title>Create Milestone</Dialog.Title>
        <Dialog.Description size="2" color="gray" mb="4">
          Add a new milestone to this project.
        </Dialog.Description>

        <form onSubmit={(e) => { e.preventDefault(); handleSubmit() }}>
          <Flex direction="column" gap="4">
            <Flex direction="column" gap="1">
              <Text size="2" weight="medium">Name *</Text>
              <TextField.Root
                value={name}
                onChange={(e) => { setName(e.target.value); setNameError(null) }}
                placeholder="Milestone name"
                autoFocus
                color={nameError ? "red" : undefined}
              />
              {nameError && <Text size="1" color="red">{nameError}</Text>}
            </Flex>

            <Flex direction="column" gap="1">
              <Text size="2" weight="medium">Description</Text>
              <TextArea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Add a description..."
                style={{ minHeight: 80 }}
              />
            </Flex>
          </Flex>

          <Flex gap="3" mt="5" justify="end">
            <Dialog.Close>
              <Button type="button" variant="soft" color="gray">Cancel</Button>
            </Dialog.Close>
            <Button type="submit" variant="solid" color="iris" disabled={!name.trim()} loading={isSubmitting}>
              Create Milestone
            </Button>
          </Flex>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  )
}
