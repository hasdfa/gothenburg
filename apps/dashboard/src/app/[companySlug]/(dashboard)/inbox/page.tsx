"use client"

import { useMemo, useState } from "react"
import {
  Badge,
  Button,
  Card,
  Flex,
  Heading,
  SegmentedControl,
  Text,
} from "@radix-ui/themes"
import { useAgents, useAgentConfigurations, useHireProposals } from "../../../../lib/hooks"
import { api } from "../../../../lib/api"
import type { HireProposalStatus } from "@gothenburg/protocol"
import styles from "./page.module.css"

type Tab = HireProposalStatus | "all"

export default function InboxPage() {
  const [tab, setTab] = useState<Tab>("pending")
  const { data: proposals, refresh, loading } = useHireProposals(tab)
  const { data: agents } = useAgents()
  const { data: configs } = useAgentConfigurations()
  const [actingId, setActingId] = useState<string | null>(null)

  const agentName = useMemo(() => {
    const map = new Map((agents ?? []).map((a) => [a.id, a.name]))
    return (id: string | null) => (id ? map.get(id) ?? id : "—")
  }, [agents])

  const configName = useMemo(() => {
    const map = new Map((configs ?? []).map((c) => [c.id, c.name]))
    return (id: string | null) => (id ? map.get(id) ?? id : "—")
  }, [configs])

  const onApprove = async (id: string) => {
    setActingId(id)
    try {
      await api.hireProposals.approve(id)
      refresh()
    } finally {
      setActingId(null)
    }
  }

  const onReject = async (id: string) => {
    setActingId(id)
    try {
      await api.hireProposals.reject(id)
      refresh()
    } finally {
      setActingId(null)
    }
  }

  const list = proposals ?? []

  return (
    <div className={styles.page}>
      <Flex justify="between" align="center" mb="4">
        <Heading size="6">Inbox</Heading>
        <SegmentedControl.Root value={tab} onValueChange={(v) => setTab(v as Tab)}>
          <SegmentedControl.Item value="pending">Pending</SegmentedControl.Item>
          <SegmentedControl.Item value="approved">Approved</SegmentedControl.Item>
          <SegmentedControl.Item value="rejected">Rejected</SegmentedControl.Item>
          <SegmentedControl.Item value="all">All</SegmentedControl.Item>
        </SegmentedControl.Root>
      </Flex>

      {loading && list.length === 0 && (
        <Text size="2" color="gray">
          Loading proposals…
        </Text>
      )}

      {!loading && list.length === 0 && (
        <Card>
          <Flex direction="column" align="center" gap="2" py="8">
            <Text size="2" color="gray">
              {tab === "pending"
                ? "No pending proposals — your agents haven't asked for any new hires."
                : `No ${tab === "all" ? "" : tab + " "}proposals.`}
            </Text>
          </Flex>
        </Card>
      )}

      <Flex direction="column" gap="3">
        {list.map((p) => {
          const isPending = p.status === "pending"
          return (
            <Card key={p.id} className={styles.proposal}>
              <Flex direction="column" gap="3">
                <Flex justify="between" align="center">
                  <Flex gap="2" align="center">
                    <Text size="2" weight="medium">
                      Hire proposal
                    </Text>
                    <Text size="1" color="gray">
                      proposed by {agentName(p.proposedByAgentId)} ·{" "}
                      {new Date(p.createdAt).toLocaleString()}
                    </Text>
                  </Flex>
                  <Badge
                    color={
                      p.status === "pending"
                        ? "blue"
                        : p.status === "approved"
                        ? "green"
                        : "red"
                    }
                  >
                    {p.status}
                  </Badge>
                </Flex>

                <div className={styles.detailGrid}>
                  <Text size="1" color="gray">
                    Name
                  </Text>
                  <Text size="2">{p.name}</Text>

                  <Text size="1" color="gray">
                    Role
                  </Text>
                  <Text size="2">{p.role}</Text>

                  <Text size="1" color="gray">
                    Reports to
                  </Text>
                  <Text size="2">{agentName(p.reportsTo)}</Text>

                  <Text size="1" color="gray">
                    Configuration
                  </Text>
                  <Text size="2">{configName(p.agentConfigurationId)}</Text>

                  {p.rolePrompt && (
                    <>
                      <Text size="1" color="gray">
                        Role prompt
                      </Text>
                      <Text size="2" style={{ whiteSpace: "pre-wrap" }}>
                        {p.rolePrompt}
                      </Text>
                    </>
                  )}

                  {p.rationale && (
                    <>
                      <Text size="1" color="gray">
                        Rationale
                      </Text>
                      <Text size="2" style={{ whiteSpace: "pre-wrap" }}>
                        {p.rationale}
                      </Text>
                    </>
                  )}
                </div>

                {isPending && (
                  <Flex gap="2" justify="end">
                    <Button
                      variant="soft"
                      color="red"
                      onClick={() => onReject(p.id)}
                      disabled={actingId === p.id}
                    >
                      Reject
                    </Button>
                    <Button onClick={() => onApprove(p.id)} disabled={actingId === p.id}>
                      Approve & Hire
                    </Button>
                  </Flex>
                )}
              </Flex>
            </Card>
          )
        })}
      </Flex>
    </div>
  )
}
