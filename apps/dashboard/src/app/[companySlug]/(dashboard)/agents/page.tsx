"use client"

import { useState } from "react"
import Link from "next/link"
import {
  Flex,
  Heading,
  Card,
  Text,
  Button,
  Grid,
  Dialog,
  TextField,
  TextArea,
  Select,
} from "@radix-ui/themes"
import { StatusBadge } from "../../../../components/common/StatusBadge"
import { AgentAvatar } from "../../../../components/common/AgentAvatar"
import { useAgents, useAgentConfigurations } from "../../../../lib/hooks"
import { api } from "../../../../lib/api"
import { useCompanyHref } from "../../../../lib/activeCompany"
import styles from "./page.module.css"

export default function AgentsPage() {
  const href = useCompanyHref()
  const { data: agents, refresh } = useAgents()
  const { data: configs } = useAgentConfigurations()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [role, setRole] = useState("")
  const [rolePrompt, setRolePrompt] = useState("")
  const [configId, setConfigId] = useState<string>("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleCreate = async () => {
    if (!name || !role) {
      setError("Name and role are required")
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      await api.agents.create({
        name,
        role,
        rolePrompt,
        agentConfigurationId: configId || null,
      })
      setOpen(false)
      setName("")
      setRole("")
      setRolePrompt("")
      setConfigId("")
      refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSubmitting(false)
    }
  }

  const list = agents ?? []

  return (
    <div className={styles.page}>
      <Flex justify="between" align="center" mb="4">
        <Heading size="6">Agents</Heading>
        <Button onClick={() => setOpen(true)}>+ Hire Employee</Button>
      </Flex>

      {list.length === 0 ? (
        <Card>
          <Flex direction="column" align="center" gap="3" py="8">
            <Text size="2" color="gray">No employees yet</Text>
            <Button onClick={() => setOpen(true)}>Hire your first employee</Button>
          </Flex>
        </Card>
      ) : (
        <Grid columns="3" gap="4">
          {list.map((agent) => (
            <Link
              key={agent.id}
              href={`/agents/${agent.id}`}
              className={styles.agentLink}
            >
              <Card className={styles.agentCard}>
                <Flex direction="column" gap="3">
                  <Flex gap="3" align="start">
                    <AgentAvatar
                      letter={agent.avatarLetter}
                      name={agent.name}
                      status={agent.status}
                      size="lg"
                    />
                    <Flex direction="column" gap="1">
                      <Text size="3" weight="medium">
                        {agent.name}
                      </Text>
                      <Text size="2" color="gray">
                        {agent.role}
                      </Text>
                      <StatusBadge status={agent.status} type="agent" size="1" />
                    </Flex>
                  </Flex>
                  <Text size="1" color="gray">
                    {agent.agentConfigurationId ? "Configured" : "No configuration"}
                  </Text>
                </Flex>
              </Card>
            </Link>
          ))}
        </Grid>
      )}

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Content style={{ maxWidth: 560 }}>
          <Dialog.Title>Hire an Employee</Dialog.Title>
          <Dialog.Description size="2" mb="4">
            Each employee uses a configured ACP client and a role-specific prompt.
          </Dialog.Description>

          <Flex direction="column" gap="3">
            <label>
              <Text as="div" size="2" mb="1" weight="medium">Name</Text>
              <TextField.Root
                placeholder="e.g. Atlas"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>

            <label>
              <Text as="div" size="2" mb="1" weight="medium">Role</Text>
              <TextField.Root
                placeholder="e.g. CEO, CTO, Engineer"
                value={role}
                onChange={(e) => setRole(e.target.value)}
              />
            </label>

            <label>
              <Text as="div" size="2" mb="1" weight="medium">Role prompt</Text>
              <TextArea
                placeholder="You are the CEO of AI Research Labs..."
                value={rolePrompt}
                onChange={(e) => setRolePrompt(e.target.value)}
                rows={4}
              />
            </label>

            <label>
              <Text as="div" size="2" mb="1" weight="medium">Agent configuration</Text>
              <Select.Root value={configId} onValueChange={setConfigId}>
                <Select.Trigger placeholder="Pick a configuration" />
                <Select.Content>
                  {(configs ?? []).map((c) => (
                    <Select.Item key={c.id} value={c.id}>
                      {c.name} ({c.registryAgentId})
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select.Root>
              {(configs ?? []).length === 0 && (
                <Text size="1" color="gray" mt="1" as="p">
                  No configurations yet — <Link href={href("/agent-configurations")}>create one</Link> first.
                </Text>
              )}
            </label>

            {error && <Text size="2" color="red">{error}</Text>}
          </Flex>

          <Flex gap="2" mt="4" justify="end">
            <Dialog.Close>
              <Button variant="soft" color="gray">Cancel</Button>
            </Dialog.Close>
            <Button onClick={handleCreate} disabled={submitting}>
              {submitting ? "Hiring…" : "Hire"}
            </Button>
          </Flex>
        </Dialog.Content>
      </Dialog.Root>
    </div>
  )
}
