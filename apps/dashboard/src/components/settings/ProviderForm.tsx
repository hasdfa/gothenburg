"use client"

import { useState, useEffect } from "react"
import { Dialog, Flex, Text, TextField, Select, Button, Switch, TextArea, Separator } from "@radix-ui/themes"
import type { Provider, CreateProviderRequest, UpdateProviderRequest, ProviderType } from "@gothenburg/protocol"
import { PROVIDER_TYPES, CLAUDE_TOOLS } from "@/lib/constants"

interface ProviderFormProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  provider?: Provider
  onSubmit: (data: CreateProviderRequest | UpdateProviderRequest) => Promise<void>
}

export function ProviderForm({ open, onOpenChange, provider, onSubmit }: ProviderFormProps) {
  const isEditing = !!provider

  // Common fields
  const [name, setName] = useState("")
  const [type, setType] = useState<ProviderType>("claude-agent")
  const [isDefault, setIsDefault] = useState(false)
  const [model, setModel] = useState("")
  const [apiKey, setApiKey] = useState("")

  // Claude Agent SDK fields
  const [allowedTools, setAllowedTools] = useState("")
  const [permissionMode, setPermissionMode] = useState("bypassPermissions")
  const [thinking, setThinking] = useState("adaptive")

  // Codex fields
  const [sandboxMode, setSandboxMode] = useState("workspace-write")
  const [cwd, setCwd] = useState("")

  // AI SDK fields
  const [aiProvider, setAiProvider] = useState("")
  const [maxSteps, setMaxSteps] = useState("")

  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return
    if (provider) {
      setName(provider.name)
      setType(provider.type)
      setIsDefault(provider.isDefault)
      setModel(provider.config.model ?? "")
      setApiKey("") // Never pre-fill masked keys
      // Type-specific
      if (provider.config.type === "claude-agent") {
        setAllowedTools(provider.config.allowedTools?.join(", ") ?? "")
        setPermissionMode(provider.config.permissionMode ?? "bypassPermissions")
        setThinking(provider.config.thinking ?? "adaptive")
      }
      if (provider.config.type === "codex") {
        setSandboxMode(provider.config.sandboxMode ?? "workspace-write")
        setCwd(provider.config.cwd ?? "")
      }
      if (provider.config.type === "ai-sdk") {
        setAiProvider(provider.config.provider ?? "")
        setMaxSteps(provider.config.maxSteps?.toString() ?? "")
      }
    } else {
      // Reset for create
      setName("")
      setType("claude-agent")
      setIsDefault(false)
      setModel("")
      setApiKey("")
      setAllowedTools(CLAUDE_TOOLS.join(", "))
      setPermissionMode("bypassPermissions")
      setThinking("adaptive")
      setSandboxMode("workspace-write")
      setCwd("")
      setAiProvider("")
      setMaxSteps("")
    }
  }, [open, provider])

  function buildConfig() {
    switch (type) {
      case "claude-agent":
        return {
          type: "claude-agent" as const,
          ...(model && { model }),
          ...(apiKey && { apiKey }),
          ...(allowedTools && { allowedTools: allowedTools.split(",").map((s) => s.trim()).filter(Boolean) }),
          ...(permissionMode && { permissionMode: permissionMode as "default" | "acceptEdits" | "bypassPermissions" | "plan" }),
          ...(thinking && { thinking }),
        }
      case "codex":
        return {
          type: "codex" as const,
          ...(model && { model }),
          ...(apiKey && { apiKey }),
          ...(sandboxMode && { sandboxMode: sandboxMode as "read-only" | "workspace-write" | "danger-full-access" }),
          ...(cwd && { cwd }),
        }
      case "ai-sdk":
        return {
          type: "ai-sdk" as const,
          ...(model && { model }),
          ...(apiKey && { apiKey }),
          ...(aiProvider && { provider: aiProvider }),
          ...(maxSteps && { maxSteps: parseInt(maxSteps) }),
        }
    }
  }

  const handleSubmit = async () => {
    if (!name.trim()) return
    setIsSubmitting(true)
    try {
      const config = buildConfig()
      if (isEditing) {
        await onSubmit({ name, isDefault, config } as UpdateProviderRequest)
      } else {
        await onSubmit({ name, type, isDefault, config } as CreateProviderRequest)
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  const modelPlaceholder = type === "claude-agent"
    ? "claude-sonnet-4-20250514"
    : type === "codex"
      ? "codex-mini"
      : "gpt-4o"

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Content maxWidth="520px">
        <Dialog.Title>{isEditing ? "Edit Provider" : "Add Provider"}</Dialog.Title>
        <Dialog.Description size="2" color="gray" mb="4">
          {isEditing
            ? "Update the provider configuration."
            : "Configure a new agent runtime backend."}
        </Dialog.Description>

        <Flex direction="column" gap="4">
          {/* Common fields */}
          <Flex direction="column" gap="1">
            <Text size="2" weight="medium">Name</Text>
            <TextField.Root
              placeholder="e.g. Claude Production"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Flex>

          <Flex direction="column" gap="1">
            <Text size="2" weight="medium">Type</Text>
            <Select.Root
              value={type}
              onValueChange={(v) => setType(v as ProviderType)}
              disabled={isEditing}
            >
              <Select.Trigger />
              <Select.Content>
                {PROVIDER_TYPES.map((t) => (
                  <Select.Item key={t.value} value={t.value}>
                    {t.label}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          </Flex>

          <Flex direction="column" gap="1">
            <Text size="2" weight="medium">Model</Text>
            <TextField.Root
              placeholder={modelPlaceholder}
              value={model}
              onChange={(e) => setModel(e.target.value)}
            />
            <Text size="1" color="gray">Leave blank to use the provider default.</Text>
          </Flex>

          <Flex direction="column" gap="1">
            <Text size="2" weight="medium">API Key</Text>
            <TextField.Root
              type="password"
              placeholder={isEditing ? "Leave blank to keep existing" : "sk-..."}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
          </Flex>

          <Flex align="center" justify="between">
            <Text size="2" weight="medium">Set as default</Text>
            <Switch checked={isDefault} onCheckedChange={setIsDefault} />
          </Flex>

          <Separator size="4" />

          {/* Type-specific fields */}
          {type === "claude-agent" && (
            <>
              <Text size="2" weight="bold" color="gray">Claude Agent SDK Settings</Text>

              <Flex direction="column" gap="1">
                <Text size="2" weight="medium">Allowed Tools</Text>
                <TextArea
                  placeholder="Read, Write, Edit, Bash, Glob, Grep"
                  value={allowedTools}
                  onChange={(e) => setAllowedTools(e.target.value)}
                  rows={2}
                />
                <Text size="1" color="gray">Comma-separated tool names.</Text>
              </Flex>

              <Flex direction="column" gap="1">
                <Text size="2" weight="medium">Permission Mode</Text>
                <Select.Root value={permissionMode} onValueChange={setPermissionMode}>
                  <Select.Trigger />
                  <Select.Content>
                    <Select.Item value="default">Default</Select.Item>
                    <Select.Item value="acceptEdits">Accept Edits</Select.Item>
                    <Select.Item value="bypassPermissions">Bypass Permissions</Select.Item>
                    <Select.Item value="plan">Plan Only</Select.Item>
                  </Select.Content>
                </Select.Root>
              </Flex>

              <Flex direction="column" gap="1">
                <Text size="2" weight="medium">Thinking</Text>
                <Select.Root value={thinking} onValueChange={setThinking}>
                  <Select.Trigger />
                  <Select.Content>
                    <Select.Item value="adaptive">Adaptive</Select.Item>
                    <Select.Item value="disabled">Disabled</Select.Item>
                  </Select.Content>
                </Select.Root>
              </Flex>
            </>
          )}

          {type === "codex" && (
            <>
              <Text size="2" weight="bold" color="gray">Codex SDK Settings</Text>

              <Flex direction="column" gap="1">
                <Text size="2" weight="medium">Sandbox Mode</Text>
                <Select.Root value={sandboxMode} onValueChange={setSandboxMode}>
                  <Select.Trigger />
                  <Select.Content>
                    <Select.Item value="read-only">Read Only</Select.Item>
                    <Select.Item value="workspace-write">Workspace Write</Select.Item>
                    <Select.Item value="danger-full-access">Full Access</Select.Item>
                  </Select.Content>
                </Select.Root>
              </Flex>

              <Flex direction="column" gap="1">
                <Text size="2" weight="medium">Working Directory</Text>
                <TextField.Root
                  placeholder="/path/to/project"
                  value={cwd}
                  onChange={(e) => setCwd(e.target.value)}
                />
              </Flex>
            </>
          )}

          {type === "ai-sdk" && (
            <>
              <Text size="2" weight="bold" color="gray">Vercel AI SDK Settings</Text>

              <Flex direction="column" gap="1">
                <Text size="2" weight="medium">Provider</Text>
                <Select.Root value={aiProvider} onValueChange={setAiProvider}>
                  <Select.Trigger placeholder="Select provider" />
                  <Select.Content>
                    <Select.Item value="anthropic">Anthropic</Select.Item>
                    <Select.Item value="openai">OpenAI</Select.Item>
                    <Select.Item value="google">Google</Select.Item>
                  </Select.Content>
                </Select.Root>
              </Flex>

              <Flex direction="column" gap="1">
                <Text size="2" weight="medium">Max Steps</Text>
                <TextField.Root
                  type="number"
                  placeholder="10"
                  value={maxSteps}
                  onChange={(e) => setMaxSteps(e.target.value)}
                />
                <Text size="1" color="gray">Max agent loop iterations.</Text>
              </Flex>
            </>
          )}
        </Flex>

        <Flex gap="3" mt="5" justify="end">
          <Dialog.Close>
            <Button variant="soft" color="gray">Cancel</Button>
          </Dialog.Close>
          <Button onClick={handleSubmit} disabled={isSubmitting || !name.trim()}>
            {isSubmitting ? "Saving..." : isEditing ? "Save Changes" : "Create Provider"}
          </Button>
        </Flex>
      </Dialog.Content>
    </Dialog.Root>
  )
}
