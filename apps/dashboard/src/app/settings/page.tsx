"use client"

import { useState } from "react"
import {
  Container,
  Heading,
  Text,
  Flex,
  Button,
  Separator,
  Spinner,
  Card,
  Tabs,
  Badge,
} from "@radix-ui/themes"
import { Plus, Bot, Settings2, Trash2, Pencil } from "lucide-react"
import { useProviders } from "@/hooks/use-providers"
import { useAgents } from "@/hooks/use-agents"
import { ProviderCard } from "@/components/settings/ProviderCard"
import { ProviderForm } from "@/components/settings/ProviderForm"
import { AgentPresetForm } from "@/components/agents/AgentPresetForm"
import { PROVIDER_TYPES } from "@/lib/constants"
import type { CreateProviderRequest, UpdateProviderRequest } from "@gothenburg/protocol"

export default function SettingsPage() {
  const {
    providers,
    isLoading: providersLoading,
    createProvider,
    updateProvider,
    deleteProvider,
  } = useProviders()
  const {
    agents,
    isLoading: agentsLoading,
    createAgent,
    updateAgent,
    deleteAgent,
  } = useAgents()

  // Provider form state
  const [providerFormOpen, setProviderFormOpen] = useState(false)
  const [editingProviderId, setEditingProviderId] = useState<string | null>(null)

  // Agent form state
  const [agentFormOpen, setAgentFormOpen] = useState(false)
  const [editingAgentId, setEditingAgentId] = useState<string | null>(null)

  const editingProvider = editingProviderId
    ? providers.find((p) => p.id === editingProviderId)
    : undefined
  const editingAgent = editingAgentId
    ? agents.find((a) => a.id === editingAgentId)
    : undefined

  return (
    <Container size="3" py="8">
      <Flex direction="column" gap="2" mb="6">
        <Heading size="7">Settings</Heading>
        <Text color="gray" size="2">
          Configure agent runtime providers and agent presets.
        </Text>
      </Flex>

      <Tabs.Root defaultValue="providers">
        <Tabs.List>
          <Tabs.Trigger value="providers">
            <Flex align="center" gap="2">
              <Settings2 size={14} />
              Providers
              {providers.length > 0 && (
                <Badge size="1" variant="soft" color="gray">{providers.length}</Badge>
              )}
            </Flex>
          </Tabs.Trigger>
          <Tabs.Trigger value="agents">
            <Flex align="center" gap="2">
              <Bot size={14} />
              Agents
              {agents.length > 0 && (
                <Badge size="1" variant="soft" color="gray">{agents.length}</Badge>
              )}
            </Flex>
          </Tabs.Trigger>
        </Tabs.List>

        {/* ── Providers Tab ── */}
        <Tabs.Content value="providers">
          <Flex direction="column" gap="4" pt="4">
            <Flex justify="between" align="center">
              <Text size="3" weight="medium" color="gray">
                Agent runtime backends that power your agents.
              </Text>
              <Button
                variant="solid"
                size="2"
                onClick={() => {
                  setEditingProviderId(null)
                  setProviderFormOpen(true)
                }}
              >
                <Plus size={14} /> Add Provider
              </Button>
            </Flex>

            {providersLoading ? (
              <Flex justify="center" py="8">
                <Spinner size="3" />
              </Flex>
            ) : providers.length === 0 ? (
              <Card>
                <Flex direction="column" align="center" gap="3" py="6">
                  <Settings2 size={32} style={{ color: "var(--gray-8)" }} />
                  <Text size="3" weight="medium">No providers configured</Text>
                  <Text size="2" color="gray" align="center">
                    Add a provider to connect Claude Agent SDK, Codex, or Vercel AI SDK.
                  </Text>
                  <Button
                    variant="soft"
                    mt="2"
                    onClick={() => {
                      setEditingProviderId(null)
                      setProviderFormOpen(true)
                    }}
                  >
                    <Plus size={14} /> Add Your First Provider
                  </Button>
                </Flex>
              </Card>
            ) : (
              <Flex direction="column" gap="3">
                {providers.map((provider) => (
                  <ProviderCard
                    key={provider.id}
                    provider={provider}
                    onEdit={() => {
                      setEditingProviderId(provider.id)
                      setProviderFormOpen(true)
                    }}
                    onDelete={() => deleteProvider(provider.id)}
                    onSetDefault={() => updateProvider(provider.id, { isDefault: true })}
                  />
                ))}
              </Flex>
            )}
          </Flex>
        </Tabs.Content>

        {/* ── Agents Tab ── */}
        <Tabs.Content value="agents">
          <Flex direction="column" gap="4" pt="4">
            <Flex justify="between" align="center">
              <Text size="3" weight="medium" color="gray">
                Reusable agent presets with provider, model, prompt, and tool configuration.
              </Text>
              <Button
                variant="solid"
                size="2"
                onClick={() => {
                  setEditingAgentId(null)
                  setAgentFormOpen(true)
                }}
                disabled={providers.length === 0}
              >
                <Plus size={14} /> Create Agent
              </Button>
            </Flex>

            {providers.length === 0 && (
              <Card>
                <Flex direction="column" align="center" gap="2" py="4">
                  <Text size="2" color="orange" weight="medium">
                    Add a provider first before creating agents.
                  </Text>
                </Flex>
              </Card>
            )}

            {agentsLoading ? (
              <Flex justify="center" py="8">
                <Spinner size="3" />
              </Flex>
            ) : agents.length === 0 ? (
              <Card>
                <Flex direction="column" align="center" gap="3" py="6">
                  <Bot size={32} style={{ color: "var(--gray-8)" }} />
                  <Text size="3" weight="medium">No agents configured</Text>
                  <Text size="2" color="gray" align="center">
                    Create agent presets with a provider, model, system prompt, and tools.
                  </Text>
                  {providers.length > 0 && (
                    <Button
                      variant="soft"
                      mt="2"
                      onClick={() => {
                        setEditingAgentId(null)
                        setAgentFormOpen(true)
                      }}
                    >
                      <Plus size={14} /> Create Your First Agent
                    </Button>
                  )}
                </Flex>
              </Card>
            ) : (
              <Flex direction="column" gap="3">
                {agents.map((agent) => {
                  const provider = providers.find((p) => p.id === agent.providerId)
                  const typeInfo = provider
                    ? PROVIDER_TYPES.find((t) => t.value === provider.type)
                    : null
                  return (
                    <Card key={agent.id}>
                      <Flex justify="between" align="center">
                        <Flex direction="column" gap="1">
                          <Flex align="center" gap="2">
                            <Text weight="medium" size="2">{agent.name}</Text>
                            <Badge size="1" variant="outline" color="gray">{agent.role}</Badge>
                          </Flex>
                          <Flex align="center" gap="2">
                            {provider && (
                              <Badge size="1" variant="soft">
                                {provider.name}
                              </Badge>
                            )}
                            {typeInfo && (
                              <Text size="1" color="gray">{typeInfo.label}</Text>
                            )}
                            {agent.model && (
                              <>
                                <Text size="1" color="gray">&middot;</Text>
                                <Text size="1" color="gray">{agent.model}</Text>
                              </>
                            )}
                            {agent.allowedTools.length > 0 && (
                              <>
                                <Text size="1" color="gray">&middot;</Text>
                                <Text size="1" color="gray">
                                  {agent.allowedTools.length} tools
                                </Text>
                              </>
                            )}
                          </Flex>
                        </Flex>
                        <Flex gap="2">
                          <Button
                            variant="ghost"
                            color="gray"
                            size="1"
                            onClick={() => {
                              setEditingAgentId(agent.id)
                              setAgentFormOpen(true)
                            }}
                          >
                            <Pencil size={14} />
                          </Button>
                          <Button
                            variant="ghost"
                            color="red"
                            size="1"
                            onClick={() => deleteAgent(agent.id)}
                          >
                            <Trash2 size={14} />
                          </Button>
                        </Flex>
                      </Flex>
                    </Card>
                  )
                })}
              </Flex>
            )}
          </Flex>
        </Tabs.Content>
      </Tabs.Root>

      {/* Dialogs */}
      <ProviderForm
        open={providerFormOpen}
        onOpenChange={setProviderFormOpen}
        provider={editingProvider}
        onSubmit={async (data) => {
          if (editingProviderId) {
            await updateProvider(editingProviderId, data as UpdateProviderRequest)
          } else {
            await createProvider(data as CreateProviderRequest)
          }
          setProviderFormOpen(false)
        }}
      />

      <AgentPresetForm
        open={agentFormOpen}
        onOpenChange={setAgentFormOpen}
        agent={editingAgent}
        onSubmit={async (data) => {
          if (editingAgentId) {
            await updateAgent(editingAgentId, data)
          } else {
            await createAgent(data as any)
          }
          setAgentFormOpen(false)
        }}
      />
    </Container>
  )
}
