"use client"

import { use, useState } from "react"
import { Flex, Heading, Text, Button, Card, Tabs, Box, Badge, TextField } from "@radix-ui/themes"
import { AgentAvatar } from "../../../../../components/common/AgentAvatar"
import { StatusBadge } from "../../../../../components/common/StatusBadge"
import {
  useAgent,
  useAgentConfigurations,
  useIssues,
  useMcpServers,
  useRuns,
} from "../../../../../lib/hooks"
import { api } from "../../../../../lib/api"
import styles from "./page.module.css"

export default function AgentDetailPage({
  params,
}: {
  params: Promise<{ agentId: string }>
}) {
  const { agentId } = use(params)
  const { data: agent, refresh: refreshAgent } = useAgent(agentId)
  const { data: configs } = useAgentConfigurations()
  const { data: issues } = useIssues()
  const { data: runs, refresh: refreshRuns } = useRuns({ agentId })
  const { data: mcpServers, refresh: refreshMcps } = useMcpServers(agentId)

  const [mcpName, setMcpName] = useState("")
  const [mcpCommand, setMcpCommand] = useState("")
  const [mcpArgs, setMcpArgs] = useState("")

  if (!agent) {
    return (
      <div className={styles.page}>
        <Text>Loading…</Text>
      </div>
    )
  }

  const issuesForAgent = (issues ?? []).filter((i) => i.assigneeIds.includes(agent.id))
  const activeIssues = issuesForAgent.filter((i) => i.status === "in_progress")
  const config = configs?.find((c) => c.id === agent.agentConfigurationId)

  const togglePause = async () => {
    if (agent.status === "paused") {
      await api.agents.resume(agent.id)
    } else {
      await api.agents.pause(agent.id)
    }
    refreshAgent()
  }

  const addMcp = async () => {
    if (!mcpName || !mcpCommand) return
    const args = mcpArgs.trim() ? mcpArgs.trim().split(/\s+/) : []
    await api.mcpServers.create(agent.id, { name: mcpName, command: mcpCommand, args })
    setMcpName("")
    setMcpCommand("")
    setMcpArgs("")
    refreshMcps()
  }

  const removeMcp = async (mcpId: string) => {
    await api.mcpServers.delete(agent.id, mcpId)
    refreshMcps()
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <Flex gap="4" align="start">
          <AgentAvatar
            letter={agent.avatarLetter}
            name={agent.name}
            status={agent.status}
            size="xl"
          />
          <Flex direction="column" gap="2">
            <Flex gap="3" align="center">
              <Heading size="6">{agent.name}</Heading>
              <StatusBadge status={agent.status} type="agent" />
            </Flex>
            <Text size="3" color="gray">{agent.role}</Text>
            <Text size="2" color="gray">
              {config ? `${config.name} (${config.registryAgentId})` : "No configuration"}
            </Text>
          </Flex>
        </Flex>

        <Flex gap="2">
          {agent.status === "paused" ? (
            <Button onClick={togglePause}>Resume</Button>
          ) : (
            <Button color="yellow" onClick={togglePause}>Pause</Button>
          )}
        </Flex>
      </div>

      <Tabs.Root defaultValue="dashboard">
        <Tabs.List>
          <Tabs.Trigger value="dashboard">Dashboard</Tabs.Trigger>
          <Tabs.Trigger value="instructions">Instructions</Tabs.Trigger>
          <Tabs.Trigger value="mcp">MCP Servers</Tabs.Trigger>
          <Tabs.Trigger value="config">Configuration</Tabs.Trigger>
          <Tabs.Trigger value="runs">Runs</Tabs.Trigger>
        </Tabs.List>

        <Box pt="4">
          <Tabs.Content value="dashboard">
            <Flex direction="column" gap="4">
              {activeIssues.length > 0 && (
                <Card className={styles.liveCard}>
                  <Flex justify="between" align="center">
                    <Flex gap="2" align="center">
                      <Badge color="green" size="1">Live</Badge>
                      <Text size="2">Working on: {activeIssues[0].title}</Text>
                    </Flex>
                  </Flex>
                </Card>
              )}

              <div className={styles.statsGrid}>
                <Card className={styles.statCard}>
                  <Text size="1" color="gray">Active Issues</Text>
                  <Text size="6" weight="bold">{activeIssues.length}</Text>
                </Card>
                <Card className={styles.statCard}>
                  <Text size="1" color="gray">Total Runs</Text>
                  <Text size="6" weight="bold">{runs?.length ?? 0}</Text>
                </Card>
                <Card className={styles.statCard}>
                  <Text size="1" color="gray">Tool Calls</Text>
                  <Text size="6" weight="bold">
                    {(runs ?? []).reduce((s, r) => s + r.toolCallCount, 0)}
                  </Text>
                </Card>
                <Card className={styles.statCard}>
                  <Text size="1" color="gray">Configuration</Text>
                  <Text size="3" weight="medium">
                    {config?.name ?? "None"}
                  </Text>
                </Card>
              </div>

              <Heading size="4">Recent Issues</Heading>
              <div className={styles.issuesList}>
                {issuesForAgent.slice(0, 5).map((issue) => (
                  <Card key={issue.id} className={styles.issueCard}>
                    <Flex justify="between" align="center">
                      <Flex gap="2" align="center">
                        <StatusBadge status={issue.status} type="issue" size="1" />
                        <Text size="2">{issue.title}</Text>
                      </Flex>
                      <Text size="1" color="gray">{issue.identifier}</Text>
                    </Flex>
                  </Card>
                ))}
                {issuesForAgent.length === 0 && (
                  <Text size="2" color="gray">No issues assigned</Text>
                )}
              </div>
            </Flex>
          </Tabs.Content>

          <Tabs.Content value="instructions">
            <Card>
              <Flex direction="column" gap="3">
                <Heading size="4">Role Prompt</Heading>
                <Text size="2" color="gray">
                  System prompt prepended to every run for this employee.
                </Text>
                <Box className={styles.instructions}>
                  <Text size="2" style={{ whiteSpace: "pre-wrap" }}>
                    {agent.rolePrompt || "(no role prompt configured)"}
                  </Text>
                </Box>
              </Flex>
            </Card>
          </Tabs.Content>

          <Tabs.Content value="mcp">
            <Flex direction="column" gap="3">
              <Heading size="4">MCP Servers</Heading>
              <Text size="2" color="gray">
                Tools registered with this employee. Each session merges these into the ACP
                <code> session/new </code> request.
              </Text>

              <Card>
                <Flex direction="column" gap="2">
                  <Text size="2" weight="medium">Add MCP server</Text>
                  <Flex gap="2">
                    <TextField.Root
                      placeholder="name (e.g. filesystem)"
                      value={mcpName}
                      onChange={(e) => setMcpName(e.target.value)}
                      style={{ flex: 1 }}
                    />
                    <TextField.Root
                      placeholder="command (e.g. npx)"
                      value={mcpCommand}
                      onChange={(e) => setMcpCommand(e.target.value)}
                      style={{ flex: 1 }}
                    />
                  </Flex>
                  <TextField.Root
                    placeholder="args (space-separated)"
                    value={mcpArgs}
                    onChange={(e) => setMcpArgs(e.target.value)}
                  />
                  <Button onClick={addMcp} disabled={!mcpName || !mcpCommand}>
                    Add
                  </Button>
                </Flex>
              </Card>

              {(mcpServers ?? []).length === 0 ? (
                <Text size="2" color="gray">No MCP servers attached</Text>
              ) : (
                (mcpServers ?? []).map((mcp) => (
                  <Card key={mcp.id}>
                    <Flex justify="between" align="center">
                      <Flex direction="column" gap="1">
                        <Text size="2" weight="medium">{mcp.name}</Text>
                        <Text size="1" color="gray">
                          {mcp.command} {mcp.args.join(" ")}
                        </Text>
                      </Flex>
                      <Button variant="ghost" color="red" onClick={() => removeMcp(mcp.id)}>
                        Remove
                      </Button>
                    </Flex>
                  </Card>
                ))
              )}
            </Flex>
          </Tabs.Content>

          <Tabs.Content value="config">
            <Card>
              <Flex direction="column" gap="3">
                <Heading size="4">Configuration</Heading>
                <div className={styles.configGrid}>
                  <div className={styles.configItem}>
                    <Text size="1" color="gray">Configuration</Text>
                    <Text size="2">{config?.name ?? "None"}</Text>
                  </div>
                  <div className={styles.configItem}>
                    <Text size="1" color="gray">Registry ID</Text>
                    <Text size="2">{config?.registryAgentId ?? "—"}</Text>
                  </div>
                  <div className={styles.configItem}>
                    <Text size="1" color="gray">Version</Text>
                    <Text size="2">{config?.registryVersion ?? "—"}</Text>
                  </div>
                  <div className={styles.configItem}>
                    <Text size="1" color="gray">Distribution</Text>
                    <Text size="2">
                      {config?.distribution.npx
                        ? `npx ${config.distribution.npx.package}`
                        : "—"}
                    </Text>
                  </div>
                </div>
              </Flex>
            </Card>
          </Tabs.Content>

          <Tabs.Content value="runs">
            <Flex direction="column" gap="3">
              <Heading size="4">Recent Runs</Heading>
              {(runs ?? []).slice(0, 10).map((run) => (
                <Card key={run.id} className={styles.runCard}>
                  <Flex justify="between" align="center">
                    <Flex direction="column" gap="1">
                      <Flex gap="2" align="center">
                        <Badge color={run.status === "running" ? "green" : run.status === "failed" ? "red" : "gray"}>
                          {run.status}
                        </Badge>
                        <Text size="2" weight="medium">#{run.id.slice(-6)}</Text>
                      </Flex>
                      <Text size="1" color="gray">
                        {run.toolCallCount} tool calls · started {new Date(run.startedAt).toLocaleString()}
                      </Text>
                      {run.errorMessage && (
                        <Text size="1" color="red">{run.errorMessage}</Text>
                      )}
                    </Flex>
                    {run.stopReason && (
                      <Text size="1" color="gray">{run.stopReason}</Text>
                    )}
                  </Flex>
                </Card>
              ))}
              {(runs ?? []).length === 0 && (
                <Text size="2" color="gray">No runs recorded</Text>
              )}
            </Flex>
          </Tabs.Content>
        </Box>
      </Tabs.Root>
    </div>
  )
}
