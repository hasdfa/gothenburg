"use client"

import { Flex, Heading, Card, Text, Button, IconButton } from "@radix-ui/themes"
import { AgentAvatar } from "../../../../components/common/AgentAvatar"
import { StatusBadge } from "../../../../components/common/StatusBadge"
import { useAgentConfigurations, useAgents } from "../../../../lib/hooks"
import type { Agent, AgentConfiguration } from "@gothenburg/protocol"
import styles from "./page.module.css"

type OrgNodeProps = {
  agent: Agent
  agents: Agent[]
  configs: AgentConfiguration[]
  level: number
}

function OrgNode({ agent, agents, configs, level }: OrgNodeProps) {
  const directReports = agent.directReports
    .map((id) => agents.find((a) => a.id === id))
    .filter((a): a is Agent => Boolean(a))
  const config = configs.find((c) => c.id === agent.agentConfigurationId)

  return (
    <div className={styles.nodeContainer}>
      <Card className={styles.orgNode}>
        <Flex direction="column" gap="2" align="center">
          <AgentAvatar
            letter={agent.avatarLetter}
            name={agent.name}
            status={agent.status}
            size="lg"
          />
          <Flex direction="column" gap="0" align="center">
            <Text size="2" weight="medium">{agent.name}</Text>
            <Text size="1" color="gray">{agent.role}</Text>
          </Flex>
          <StatusBadge status={agent.status} type="agent" size="1" />
          <Text size="1" color="gray" className={styles.adapter}>
            {config ? config.registryAgentId : "no config"}
          </Text>
        </Flex>
      </Card>

      {directReports.length > 0 && (
        <>
          <div className={styles.connector} />
          <div className={styles.childrenContainer}>
            {directReports.map((report) => (
              <OrgNode
                key={report.id}
                agent={report}
                agents={agents}
                configs={configs}
                level={level + 1}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

export default function OrgPage() {
  const { data: agents } = useAgents()
  const { data: configs } = useAgentConfigurations()
  const all = agents ?? []
  const rootAgents = all.filter((a) => !a.reportsTo)

  return (
    <div className={styles.page}>
      <Flex justify="between" align="center" mb="4">
        <Heading size="6">Org Chart</Heading>
        <Flex gap="2">
          <Button variant="outline">Import company</Button>
          <Button variant="outline">Export company</Button>
        </Flex>
      </Flex>

      <Flex gap="2" mb="4">
        <IconButton variant="outline" size="2">+</IconButton>
        <IconButton variant="outline" size="2">−</IconButton>
        <IconButton variant="outline" size="2">⊡</IconButton>
      </Flex>

      <div className={styles.chartContainer}>
        <div className={styles.chart}>
          {rootAgents.length === 0 ? (
            <Text size="2" color="gray">
              No employees yet — hire one from the Agents page.
            </Text>
          ) : (
            rootAgents.map((agent) => (
              <OrgNode
                key={agent.id}
                agent={agent}
                agents={all}
                configs={configs ?? []}
                level={0}
              />
            ))
          )}
        </div>
      </div>
    </div>
  )
}
