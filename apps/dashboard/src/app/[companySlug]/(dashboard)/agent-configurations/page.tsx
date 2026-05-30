"use client"

import { useState } from "react"
import {
  Flex,
  Heading,
  Card,
  Text,
  Button,
  Dialog,
  TextField,
  Select,
  IconButton,
  Badge,
} from "@radix-ui/themes"
import { useAcpRegistry, useAgentConfigurations } from "../../../../lib/hooks"
import { api } from "../../../../lib/api"
import styles from "./page.module.css"

export default function AgentConfigurationsPage() {
  const { data: configs, refresh } = useAgentConfigurations()
  const { data: registry, loading: registryLoading } = useAcpRegistry()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [registryAgentId, setRegistryAgentId] = useState<string>("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleCreate = async () => {
    if (!name || !registryAgentId) {
      setError("Name and registry agent are required")
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      await api.agentConfigurations.create({ name, registryAgentId })
      setOpen(false)
      setName("")
      setRegistryAgentId("")
      refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this configuration?")) return
    await api.agentConfigurations.delete(id)
    refresh()
  }

  const sortedRegistry = (registry?.agents ?? []).slice().sort((a, b) => a.name.localeCompare(b.name))

  return (
    <div className={styles.page}>
      <Flex justify="between" align="center" mb="4">
        <Flex direction="column" gap="1">
          <Heading size="6">Agent Configurations</Heading>
          <Text size="2" color="gray">
            Configured ACP clients available to your employees
          </Text>
        </Flex>
        <Button onClick={() => setOpen(true)}>+ New Configuration</Button>
      </Flex>

      <Flex direction="column" gap="3">
        {(configs ?? []).length === 0 ? (
          <Card>
            <Flex direction="column" align="center" gap="3" py="6">
              <Text size="2" color="gray">
                No configurations yet. Add one to start hiring employees.
              </Text>
              <Button onClick={() => setOpen(true)}>Add your first configuration</Button>
            </Flex>
          </Card>
        ) : (
          (configs ?? []).map((config) => (
            <Card key={config.id} className={styles.configCard}>
              <Flex justify="between" align="start" gap="3">
                <Flex direction="column" gap="1" style={{ flex: 1 }}>
                  <Flex gap="2" align="center">
                    <Text size="3" weight="medium">
                      {config.name}
                    </Text>
                    <Badge variant="soft">{config.registryAgentId}</Badge>
                    <Badge variant="outline">v{config.registryVersion}</Badge>
                  </Flex>
                  <Text size="1" color="gray">
                    {config.distribution.npx
                      ? `npx ${config.distribution.npx.package}`
                      : "binary distribution"}
                  </Text>
                </Flex>
                <IconButton variant="ghost" color="red" onClick={() => handleDelete(config.id)}>
                  ×
                </IconButton>
              </Flex>
            </Card>
          ))
        )}
      </Flex>

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Content style={{ maxWidth: 520 }}>
          <Dialog.Title>New Agent Configuration</Dialog.Title>
          <Dialog.Description size="2" mb="4">
            Pick an ACP client from the registry. You can hire employees that use this configuration.
          </Dialog.Description>

          <Flex direction="column" gap="3">
            <label>
              <Text as="div" size="2" mb="1" weight="medium">
                Name
              </Text>
              <TextField.Root
                placeholder="e.g. Claude (work laptop)"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>

            <label>
              <Text as="div" size="2" mb="1" weight="medium">
                ACP Registry Agent
              </Text>
              {registryLoading ? (
                <Text size="2" color="gray">Loading registry…</Text>
              ) : (
                <Select.Root value={registryAgentId} onValueChange={setRegistryAgentId}>
                  <Select.Trigger placeholder="Pick an ACP client" />
                  <Select.Content>
                    {sortedRegistry.map((agent) => (
                      <Select.Item key={agent.id} value={agent.id}>
                        {agent.name} (v{agent.version})
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select.Root>
              )}
            </label>

            {error && (
              <Text size="2" color="red">
                {error}
              </Text>
            )}
          </Flex>

          <Flex gap="2" mt="4" justify="end">
            <Dialog.Close>
              <Button variant="soft" color="gray">
                Cancel
              </Button>
            </Dialog.Close>
            <Button onClick={handleCreate} disabled={submitting}>
              {submitting ? "Creating…" : "Create"}
            </Button>
          </Flex>
        </Dialog.Content>
      </Dialog.Root>
    </div>
  )
}
