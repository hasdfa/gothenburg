"use client"

import { Badge, Button, Flex, Text } from "@radix-ui/themes"
import {
  Archive,
  CalendarClock,
  Copy,
  ExternalLink,
  PanelRightOpen,
  Tag,
} from "lucide-react"
import {
  BOARD_ASSIGNEE_ID,
  type Agent,
  type Issue,
  type Project,
} from "@gothenburg/protocol"
import { AgentAvatar } from "../common/AgentAvatar"
import { StatusBadge } from "../common/StatusBadge"
import { IssueAssigneePicker } from "./IssueAssigneePicker"
import { IssueDatePicker } from "./IssueDatePicker"
import { IssueEstimatePicker } from "./IssueEstimatePicker"
import { IssueLabelEditor } from "./IssueLabelEditor"
import { IssuePriorityPicker } from "./IssuePriorityPicker"
import { IssueProjectPicker } from "./IssueProjectPicker"
import { IssueStatusPicker } from "./IssueStatusPicker"
import styles from "./IssueInspectorPanel.module.css"

type Props = {
  issue: Issue
  agents: Agent[]
  projects: Project[]
  labels: string[]
  onPatch: (id: string, patch: Partial<Issue>) => void
  onArchive: (issue: Issue, archived: boolean) => void
  onDuplicate: (issue: Issue) => void
  onOpen: (issue: Issue) => void
}

const formatDate = (value: string | null): string => {
  if (!value) return "No date"
  const date = new Date(`${value}T00:00:00`)
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

const isOverdue = (issue: Issue): boolean =>
  Boolean(
    issue.dueDate &&
      issue.status !== "done" &&
      issue.status !== "cancelled" &&
      issue.dueDate < new Date().toISOString().slice(0, 10)
  )

function AssigneePreview({ issue, agents }: { issue: Issue; agents: Agent[] }) {
  if (issue.assigneeIds.length === 0) {
    return <span className={styles.emptyValue}>Unassigned</span>
  }

  const boardAssigned = issue.assigneeIds.includes(BOARD_ASSIGNEE_ID)
  const assignedAgents = issue.assigneeIds
    .map((id) => agents.find((agent) => agent.id === id))
    .filter((agent): agent is Agent => Boolean(agent))

  return (
    <Flex align="center" gap="1" wrap="wrap">
      {boardAssigned && <span className={styles.boardBadge}>Board</span>}
      {assignedAgents.slice(0, 3).map((agent) => (
        <AgentAvatar
          key={agent.id}
          letter={agent.avatarLetter}
          name={agent.name}
          status={agent.status}
          size="sm"
          showStatus={agent.status === "running"}
        />
      ))}
      {assignedAgents.length > 3 && (
        <Text size="1" color="gray">+{assignedAgents.length - 3}</Text>
      )}
    </Flex>
  )
}

export function IssueInspectorPanel({
  issue,
  agents,
  projects,
  labels,
  onPatch,
  onArchive,
  onDuplicate,
  onOpen,
}: Props) {
  const project = issue.projectId ? projects.find((p) => p.id === issue.projectId) : null
  const dueLabel = formatDate(issue.dueDate)

  return (
    <aside className={styles.panel} aria-label={`${issue.identifier} preview`}>
      <Flex justify="between" align="start" gap="3">
        <div className={styles.titleStack}>
          <Flex gap="2" align="center" wrap="wrap">
            <Text size="1" color="gray" className={styles.identifier}>
              {issue.identifier}
            </Text>
            {issue.archivedAt && <Badge size="1" color="gray">Archived</Badge>}
          </Flex>
          <Text size="3" weight="medium" className={styles.title}>
            {issue.title}
          </Text>
        </div>
        <Button size="1" variant="ghost" color="gray" onClick={() => onOpen(issue)}>
          <ExternalLink size={14} />
        </Button>
      </Flex>

      <Flex gap="2" wrap="wrap" mt="3">
        <IssueStatusPicker value={issue.status} onChange={(status) => onPatch(issue.id, { status })}>
          <StatusBadge status={issue.status} type="issue" />
        </IssueStatusPicker>
        <IssuePriorityPicker value={issue.priority} onChange={(priority) => onPatch(issue.id, { priority })}>
          <StatusBadge status={issue.priority} type="priority" />
        </IssuePriorityPicker>
      </Flex>

      <div className={styles.section}>
        <Property label="Owner">
          <IssueAssigneePicker
            value={issue.assigneeIds}
            agents={agents}
            onChange={(assigneeIds) => onPatch(issue.id, { assigneeIds })}
          >
            <AssigneePreview issue={issue} agents={agents} />
          </IssueAssigneePicker>
        </Property>
        <Property label="Estimate">
          <IssueEstimatePicker value={issue.estimate} onChange={(estimate) => onPatch(issue.id, { estimate })}>
            <span className={styles.valueChip}>{issue.estimate == null ? "No estimate" : `${issue.estimate} pt`}</span>
          </IssueEstimatePicker>
        </Property>
        <Property label="Due">
          <IssueDatePicker value={issue.dueDate} onChange={(dueDate) => onPatch(issue.id, { dueDate })}>
            <span className={`${styles.valueChip} ${isOverdue(issue) ? styles.overdue : ""}`}>
              <CalendarClock size={12} />
              {dueLabel}
            </span>
          </IssueDatePicker>
        </Property>
        {projects.length > 0 && (
          <Property label="Project">
            <IssueProjectPicker
              value={issue.projectId}
              projects={projects}
              onChange={(projectId) => onPatch(issue.id, { projectId })}
            >
              <span className={styles.valueChip}>{project?.name ?? "No project"}</span>
            </IssueProjectPicker>
          </Property>
        )}
        <Property label="Labels">
          <IssueLabelEditor
            value={issue.labels}
            suggestions={labels}
            onChange={(next) => onPatch(issue.id, { labels: next })}
          >
            <span className={styles.valueChip}>
              <Tag size={12} />
              {issue.labels.length === 0 ? "No labels" : `${issue.labels.length} label${issue.labels.length === 1 ? "" : "s"}`}
            </span>
          </IssueLabelEditor>
        </Property>
      </div>

      <div className={styles.description}>
        <Text size="1" color="gray" weight="medium">Description</Text>
        <Text size="2" color={issue.description ? undefined : "gray"} className={styles.descriptionText}>
          {issue.description || "No description"}
        </Text>
      </div>

      <Flex gap="2" wrap="wrap" className={styles.actions}>
        <Button size="1" variant="soft" color="gray" onClick={() => onOpen(issue)}>
          <PanelRightOpen size={14} /> Open
        </Button>
        <Button size="1" variant="soft" color="gray" onClick={() => onDuplicate(issue)}>
          <Copy size={14} /> Duplicate
        </Button>
        <Button size="1" variant="soft" color="gray" onClick={() => onArchive(issue, !issue.archivedAt)}>
          <Archive size={14} /> {issue.archivedAt ? "Unarchive" : "Archive"}
        </Button>
      </Flex>
    </aside>
  )
}

function Property({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={styles.property}>
      <Text size="1" color="gray">{label}</Text>
      <div className={styles.propertyValue}>{children}</div>
    </div>
  )
}
