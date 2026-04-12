"use client"

import { useState, useEffect } from "react"
import { Dialog, Flex, Text, TextField, TextArea, Select, Button, Separator, Badge } from "@radix-ui/themes"
import type { Agent, CreateAgentRequest, UpdateAgentRequest, ProviderId } from "@gothenburg/protocol"
import { useProviders } from "@/hooks/use-providers"
import { PROVIDER_TYPES, CLAUDE_TOOLS } from "@/lib/constants"

interface AgentPresetFormProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  agent?: Agent
  onSubmit: (data: CreateAgentRequest | UpdateAgentRequest) => Promise<void>
}

export function AgentPresetForm({ open, onOpenChange, agent, onSubmit }: AgentPresetFormProps) {
  const { providers } = useProviders()
  const isEditing = !!agent

  const [name, setName] = useState("")
  const [role, setRole] = useState("")
  const [providerId, setProviderId] = useState("")
  const [model, setModel] = useState("")
  const [systemPrompt, setSystemPrompt] = useState("")
  const [allowedTools, setAllowedTools] = useState("")
  const [maxBudgetUsd, setMaxBudgetUsd] = useState("")
  const [maxSteps, setMaxSteps] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return
    if (agent) {
      setName(agent.name)
      setRole(agent.role)
      setProviderId(agent.providerId)
      setModel(agent.model)
      setSystemPrompt(agent.systemPrompt)
      setAllowedTools(agent.allowedTools.join(", "))
      setMaxBudgetUsd(agent.maxBudgetUsd ? agent.maxBudgetUsd.toString() : "")
      setMaxSteps(agent.maxSteps ? agent.maxSteps.toString() : "")
    } else {
      setName("")
      setRole("")
      setModel("")
      setSystemPrompt("")
      setAllowedTools("")
      setMaxBudgetUsd("")
      setMaxSteps("")
      // Auto-select default provider
      const defaultProvider = providers.find((p) => p.isDefault)
      setProviderId(defaultProvider?.id ?? providers[0]?.id ?? "")
    }
  }, [open, agent, providers])

  const selectedProvider = providers.find((p) => p.id === providerId)
  const selectedType = selectedProvider?.type
  const typeInfo = PROVIDER_TYPES.find((t) => t.value === selectedType)

  const modelPlaceholder = selectedType === "claude-agent"
    ? selectedProvider?.config.model || "claude-sonnet-4-20250514"
    : selectedType === "codex"
      ? selectedProvider?.config.model || "codex-mini"
      : selectedProvider?.config.model || "gpt-4o"

  const handleSubmit = async () => {
    if (!name.trim() || !providerId) return
    setIsSubmitting(true)
    try {
      const data: CreateAgentRequest | UpdateAgentRequest = {
        name,
        role,
        providerId: providerId as ProviderId,
        ...(model && { model }),
        ...(systemPrompt && { systemPrompt }),
        ...(allowedTools && {
          allowedTools: allowedTools.split(",").map((s) => s.trim()).filter(Boolean),
        }),
        ...(maxBudgetUsd && { maxBudgetUsd: parseFloat(maxBudgetUsd) }),
        ...(maxSteps && { maxSteps: parseInt(maxSteps) }),
      }
      await onSubmit(data)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Content maxWidth="560px">
        <Dialog.Title>{isEditing ? "Edit Agent" : "Create Agent"}</Dialog.Title>
        <Dialog.Description size="2" color="gray" mb="4">
          {isEditing
            ? "Update the agent preset configuration."
            : "Configure a new agent with provider, model, and tools."}
        </Dialog.Description>

        <Flex direction="column" gap="4">
          {/* Identity */}
          <Flex gap="3">
            <Flex direction="column" gap="1" style={{ flex: 1 }}>
              <Text size="2" weight="medium">Name</Text>
              <TextField.Root
                placeholder="e.g. Code Reviewer"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Flex>
            <Flex direction="column" gap="1" style={{ flex: 1 }}>
              <Text size="2" weight="medium">Role</Text>
              <TextField.Root
                placeholder="e.g. reviewer, coder, analyst"
                value={role}
                onChange={(e) => setRole(e.target.value)}
              />
            </Flex>
          </Flex>

          <Separator size="4" />

          {/* Provider & Model */}
          <Flex direction="column" gap="1">
            <Text size="2" weight="medium">Provider</Text>
            {providers.length === 0 ? (
              <Text size="2" color="red">
                No providers configured. Go to Settings to add one.
              </Text>
            ) : (
              <Select.Root value={providerId} onValueChange={setProviderId}>
                <Select.Trigger />
                <Select.Content>
                  {providers.map((p) => {
                    const pType = PROVIDER_TYPES.find((t) => t.value === p.type)
                    return (
                      <Select.Item key={p.id} value={p.id}>
                        {p.name} ({pType?.label ?? p.type})
                        {p.isDefault ? " ★" : ""}
                      </Select.Item>
                    )
                  })}
                </Select.Content>
              </Select.Root>
            )}
            {selectedProvider && (
              <Flex align="center" gap="2" mt="1">
                <Badge size="1" variant="outline" color="gray">
                  {typeInfo?.label}
                </Badge>
                {selectedProvider.config.model && (
                  <Text size="1" color="gray">Default model: {selectedProvider.config.model}</Text>
                )}
              </Flex>
            )}
          </Flex>

          <Flex direction="column" gap="1">
            <Text size="2" weight="medium">Model Override</Text>
            <TextField.Root
              placeholder={modelPlaceholder}
              value={model}
              onChange={(e) => setModel(e.target.value)}
            />
            <Text size="1" color="gray">
              Leave blank to use the provider&apos;s default model.
            </Text>
          </Flex>

          <Separator size="4" />

          {/* System prompt */}
          <Flex direction="column" gap="1">
            <Text size="2" weight="medium">System Prompt</Text>
            <TextArea
              placeholder="You are a helpful coding assistant that..."
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              rows={4}
            />
          </Flex>

          {/* Tools */}
          <Flex direction="column" gap="1">
            <Text size="2" weight="medium">Allowed Tools</Text>
            <TextArea
              placeholder={CLAUDE_TOOLS.join(", ")}
              value={allowedTools}
              onChange={(e) => setAllowedTools(e.target.value)}
              rows={2}
            />
            <Text size="1" color="gray">
              Comma-separated. Overrides the provider&apos;s tool list for this agent.
            </Text>
          </Flex>

          {/* Limits */}
          <Flex gap="3">
            <Flex direction="column" gap="1" style={{ flex: 1 }}>
              <Text size="2" weight="medium">Max Budget (USD)</Text>
              <TextField.Root
                type="number"
                placeholder="0 = unlimited"
                value={maxBudgetUsd}
                onChange={(e) => setMaxBudgetUsd(e.target.value)}
              />
            </Flex>
            <Flex direction="column" gap="1" style={{ flex: 1 }}>
              <Text size="2" weight="medium">Max Steps</Text>
              <TextField.Root
                type="number"
                placeholder="0 = unlimited"
                value={maxSteps}
                onChange={(e) => setMaxSteps(e.target.value)}
              />
            </Flex>
          </Flex>
        </Flex>

        <Flex gap="3" mt="5" justify="end">
          <Dialog.Close>
            <Button variant="soft" color="gray">Cancel</Button>
          </Dialog.Close>
          <Button
            onClick={handleSubmit}
            disabled={isSubmitting || !name.trim() || !providerId}
          >
            {isSubmitting ? "Saving..." : isEditing ? "Save Changes" : "Create Agent"}
          </Button>
        </Flex>
      </Dialog.Content>
    </Dialog.Root>
  )
}
