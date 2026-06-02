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
import {
  useAgents,
  useAgentConfigurations,
  useHireProposals,
  usePlanProposals,
  useMergeProposals,
} from "../../../../lib/hooks"
import { api } from "../../../../lib/api"
import { BOARD_ASSIGNEE_ID } from "@gothenburg/protocol"
import type { HireProposalStatus, MergeProposal, PlanProposal } from "@gothenburg/protocol"
import styles from "./page.module.css"

type Tab = HireProposalStatus | "all"

function MergeProposalCard({
  proposal,
  agentName,
  onDone,
}: {
  proposal: MergeProposal
  agentName: (id: string | null) => string
  onDone: () => void
}) {
  const [acting, setActing] = useState(false)
  const [note, setNote] = useState("")
  const isPending = proposal.status === "pending"

  const approve = async () => {
    setActing(true)
    try {
      await api.mergeProposals.approve(proposal.id)
      onDone()
    } finally {
      setActing(false)
    }
  }
  const reject = async () => {
    setActing(true)
    try {
      await api.mergeProposals.reject(proposal.id, note.trim() || undefined)
      onDone()
    } finally {
      setActing(false)
    }
  }

  return (
    <Card className={styles.proposal}>
      <Flex direction="column" gap="3">
        <Flex justify="between" align="center">
          <Flex gap="2" align="center">
            <Text size="2" weight="medium">
              Merge proposal
            </Text>
            <Text size="1" color="gray">
              {proposal.childIssueIds.length} sub-tasks · by {agentName(proposal.proposedByAgentId)} ·{" "}
              {new Date(proposal.createdAt).toLocaleString()}
            </Text>
          </Flex>
          <Badge
            color={
              proposal.status === "pending" ? "blue" : proposal.status === "approved" ? "green" : "red"
            }
          >
            {proposal.status}
          </Badge>
        </Flex>

        <Text size="2" style={{ whiteSpace: "pre-wrap" }}>
          {proposal.summary}
        </Text>

        {proposal.status === "rejected" && proposal.rejectionNote && (
          <Text size="1" color="red">
            Rejected: {proposal.rejectionNote}
          </Text>
        )}

        {isPending && (
          <div className={styles.rejectRow}>
            <input
              placeholder="Optional feedback (reopens the sub-tasks)…"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={acting}
            />
            <Button variant="soft" color="red" onClick={reject} disabled={acting}>
              Reject
            </Button>
            <Button color="green" onClick={approve} disabled={acting}>
              Approve &amp; Close
            </Button>
          </div>
        )}
      </Flex>
    </Card>
  )
}

/** Resolve, per node, the list of node indices that block it (incoming edges). */
function blockedByMap(proposal: PlanProposal): Map<number, number[]> {
  const map = new Map<number, number[]>()
  for (const e of proposal.edges) {
    const arr = map.get(e.toIndex) ?? []
    arr.push(e.fromIndex)
    map.set(e.toIndex, arr)
  }
  return map
}

function PlanProposalCard({
  proposal,
  agentName,
  onDone,
}: {
  proposal: PlanProposal
  agentName: (id: string | null) => string
  onDone: () => void
}) {
  const [acting, setActing] = useState(false)
  const [note, setNote] = useState("")
  const isPending = proposal.status === "pending"
  const blockedBy = useMemo(() => blockedByMap(proposal), [proposal])

  const approve = async () => {
    setActing(true)
    try {
      await api.planProposals.approve(proposal.id)
      onDone()
    } finally {
      setActing(false)
    }
  }
  const reject = async () => {
    setActing(true)
    try {
      await api.planProposals.reject(proposal.id, note.trim() || undefined)
      onDone()
    } finally {
      setActing(false)
    }
  }

  return (
    <Card className={styles.proposal}>
      <Flex direction="column" gap="3">
        <Flex justify="between" align="center">
          <Flex gap="2" align="center">
            <Text size="2" weight="medium">
              Plan proposal
            </Text>
            <Text size="1" color="gray">
              {proposal.nodes.length} steps · proposed by {agentName(proposal.proposedByAgentId)} ·{" "}
              {new Date(proposal.createdAt).toLocaleString()}
            </Text>
          </Flex>
          <Badge
            color={
              proposal.status === "pending"
                ? "blue"
                : proposal.status === "approved"
                ? "green"
                : "red"
            }
          >
            {proposal.status}
          </Badge>
        </Flex>

        {proposal.rationale && (
          <Text size="2" color="gray" style={{ whiteSpace: "pre-wrap" }}>
            {proposal.rationale}
          </Text>
        )}

        {proposal.requiredFromUser.length > 0 && (
          <div className={styles.briefBox}>
            <Text size="1" weight="medium" color="amber" as="div" mb="1">
              ⚑ Needs from you ({proposal.requiredFromUser.length})
            </Text>
            {proposal.requiredFromUser.map((r, i) => (
              <Text key={i} size="1" color="gray" as="div">• {r}</Text>
            ))}
          </div>
        )}

        {proposal.deliverables.length > 0 && (
          <div className={styles.briefBox}>
            <Text size="1" weight="medium" color="green" as="div" mb="1">
              📦 You&apos;ll receive
            </Text>
            {proposal.deliverables.map((d, i) => (
              <Text key={i} size="1" color="gray" as="div">• {d}</Text>
            ))}
          </div>
        )}

        <div>
          {proposal.nodes.map((node, i) => {
            const deps = blockedBy.get(i) ?? []
            return (
              <div key={i} className={styles.planNode}>
                <span className={styles.nodeIndex}>{i}</span>
                <Flex direction="column" gap="1" style={{ flex: 1 }}>
                  <Text size="2" weight="medium">
                    {node.title}
                  </Text>
                  {node.description && (
                    <Text size="1" color="gray">
                      {node.description}
                    </Text>
                  )}
                  {node.acceptanceCriteria && (
                    <Text size="1" color="green">
                      ✓ done when: {node.acceptanceCriteria}
                    </Text>
                  )}
                  <Flex gap="2" align="center" wrap="wrap">
                    {node.suggestedAssigneeId === BOARD_ASSIGNEE_ID ? (
                      <Badge variant="soft" color="amber">⚑ you provide this</Badge>
                    ) : (
                      <Badge variant="soft" color="gray">{agentName(node.suggestedAssigneeId)}</Badge>
                    )}
                    {deps.length === 0 ? (
                      <Badge variant="soft" color="green">
                        runs immediately
                      </Badge>
                    ) : (
                      <Badge variant="soft" color="orange">
                        blocked by {deps.map((d) => `#${d}`).join(", ")}
                      </Badge>
                    )}
                  </Flex>
                </Flex>
              </div>
            )
          })}
        </div>

        {proposal.status === "rejected" && proposal.rejectionNote && (
          <Text size="1" color="red">
            Rejected: {proposal.rejectionNote}
          </Text>
        )}

        {isPending && (
          <div className={styles.rejectRow}>
            <input
              placeholder="Optional feedback (triggers a revised plan)…"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={acting}
            />
            <Button variant="soft" color="red" onClick={reject} disabled={acting}>
              Reject
            </Button>
            <Button onClick={approve} disabled={acting}>
              Approve &amp; Run
            </Button>
          </div>
        )}
      </Flex>
    </Card>
  )
}

export default function InboxPage() {
  const [tab, setTab] = useState<Tab>("pending")
  const { data: merges, refresh: refreshMerges, loading: mergesLoading } = useMergeProposals(tab)
  const { data: plans, refresh: refreshPlans, loading: plansLoading } = usePlanProposals(tab)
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

  const hireList = proposals ?? []
  const planList = plans ?? []
  const mergeList = merges ?? []
  const nothing =
    !loading &&
    !plansLoading &&
    !mergesLoading &&
    hireList.length === 0 &&
    planList.length === 0 &&
    mergeList.length === 0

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

      {nothing && (
        <Card>
          <Flex direction="column" align="center" gap="2" py="8">
            <Text size="2" color="gray">
              {tab === "pending"
                ? "Nothing waiting on you — no plans or hires to review."
                : `No ${tab === "all" ? "" : tab + " "}items.`}
            </Text>
          </Flex>
        </Card>
      )}

      {mergeList.length > 0 && (
        <>
          <Text size="1" color="gray" className={styles.sectionLabel} mb="2" as="div">
            Merge proposals
          </Text>
          <Flex direction="column" gap="3" mb="5">
            {mergeList.map((m) => (
              <MergeProposalCard
                key={m.id}
                proposal={m}
                agentName={agentName}
                onDone={refreshMerges}
              />
            ))}
          </Flex>
        </>
      )}

      {planList.length > 0 && (
        <>
          <Text size="1" color="gray" className={styles.sectionLabel} mb="2" as="div">
            Plan proposals
          </Text>
          <Flex direction="column" gap="3" mb="5">
            {planList.map((p) => (
              <PlanProposalCard
                key={p.id}
                proposal={p}
                agentName={agentName}
                onDone={refreshPlans}
              />
            ))}
          </Flex>
        </>
      )}

      {hireList.length > 0 && (
        <Text size="1" color="gray" className={styles.sectionLabel} mb="2" as="div">
          Hire proposals
        </Text>
      )}
      <Flex direction="column" gap="3">
        {hireList.map((p) => {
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
                      Approve &amp; Hire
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
