"use client"

import Link from "next/link"
import { Badge, Checkbox, DropdownMenu, Flex, Text } from "@radix-ui/themes"
import { Archive, CalendarClock, Copy, MoreHorizontal, Tag, Trash2 } from "lucide-react"
import type { Agent, Issue, Project } from "@gothenburg/protocol"
import { AgentAvatar } from "../common/AgentAvatar"
import { StatusBadge } from "../common/StatusBadge"
import { IssueAssigneePicker } from "./IssueAssigneePicker"
import { IssueDatePicker } from "./IssueDatePicker"
import { IssueEstimatePicker } from "./IssueEstimatePicker"
import { IssueLabelEditor } from "./IssueLabelEditor"
import { IssuePriorityPicker } from "./IssuePriorityPicker"
import { IssueProjectPicker } from "./IssueProjectPicker"
import { IssueStatusPicker } from "./IssueStatusPicker"
import styles from "./IssueListView.module.css"

type Props = {
  issues: Issue[]
  agents: Agent[]
  projects: Project[]
  labels: string[]
  selectedIds: Set<string>
  onToggleSelect: (id: string, index: number, range: boolean) => void
  onFocusIssue: (id: string, index: number) => void
  onPatch: (id: string, patch: Partial<Issue>) => void
  onArchive: (issue: Issue, archived: boolean) => void
  onDuplicate: (issue: Issue) => void
  onDelete: (issue: Issue) => void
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

const isInteractiveTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false
  return Boolean(
    target.closest(
      "a,button,input,textarea,select,[role='button'],[role='menuitem'],[data-radix-collection-item]"
    )
  )
}

export function IssueListView({
  issues,
  agents,
  projects,
  labels,
  selectedIds,
  onToggleSelect,
  onFocusIssue,
  onPatch,
  onArchive,
  onDuplicate,
  onDelete,
}: Props) {
  return (
    <div className={styles.list} role="grid" aria-label="Issues">
      <div className={styles.headerRow}>
        <span />
        <Text size="1" color="gray">Issue</Text>
        <Text size="1" color="gray">Priority</Text>
        <Text size="1" color="gray">Owner</Text>
        <Text size="1" color="gray">Estimate</Text>
        <Text size="1" color="gray">Due</Text>
        <Text size="1" color="gray">Project</Text>
        <span />
      </div>

      {issues.map((issue, index) => {
        const selected = selectedIds.has(issue.id)
        const assignees = issue.assigneeIds
          .map((id) => agents.find((a) => a.id === id))
          .filter((a): a is Agent => Boolean(a))
        const firstAgent = assignees[0]
        const project = issue.projectId
          ? projects.find((p) => p.id === issue.projectId) ?? null
          : null

        return (
          <div
            key={issue.id}
            className={`${styles.row} ${selected ? styles.rowSelected : ""}`}
            role="row"
            onClick={(e) => {
              if (isInteractiveTarget(e.target)) return
              if (e.metaKey || e.ctrlKey) {
                onToggleSelect(issue.id, index, false)
                return
              }
              onFocusIssue(issue.id, index)
            }}
          >
            <div className={styles.selectCell} onClick={(e) => e.stopPropagation()}>
              <Checkbox
                checked={selected}
                onClick={(e) => onToggleSelect(issue.id, index, e.shiftKey)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault()
                    onToggleSelect(issue.id, index, e.shiftKey)
                  }
                }}
                aria-label={`Select ${issue.identifier}`}
              />
            </div>

            <div className={styles.issueCell}>
              <IssueStatusPicker
                value={issue.status}
                onChange={(status) => onPatch(issue.id, { status })}
              >
                <StatusBadge status={issue.status} type="issue" />
              </IssueStatusPicker>
              <div className={styles.titleStack}>
                <Link href={`/issues/${issue.identifier}`} className={styles.titleLink}>
                  {issue.title}
                </Link>
                <Flex gap="2" align="center" wrap="wrap">
                  <Text size="1" color="gray" className={styles.identifier}>
                    {issue.identifier}
                  </Text>
                  {issue.archivedAt && <Badge size="1" color="gray">Archived</Badge>}
                  {issue.labels.slice(0, 3).map((label) => (
                    <Badge key={label} size="1" variant="outline" color="gray">
                      {label}
                    </Badge>
                  ))}
                  {issue.labels.length > 3 && (
                    <Badge size="1" variant="outline" color="gray">
                      +{issue.labels.length - 3}
                    </Badge>
                  )}
                  <IssueLabelEditor
                    value={issue.labels}
                    suggestions={labels}
                    onChange={(next) => onPatch(issue.id, { labels: next })}
                  >
                    <span className={styles.inlineAction} title="Edit labels">
                      <Tag size={12} />
                      {issue.labels.length === 0 ? "Label" : ""}
                    </span>
                  </IssueLabelEditor>
                </Flex>
              </div>
            </div>

            <IssuePriorityPicker
              value={issue.priority}
              onChange={(priority) => onPatch(issue.id, { priority })}
            >
              <StatusBadge status={issue.priority} type="priority" />
            </IssuePriorityPicker>

            <IssueAssigneePicker
              value={issue.assigneeIds}
              agents={agents}
              onChange={(assigneeIds) => onPatch(issue.id, { assigneeIds })}
            >
              {firstAgent ? (
                <Flex gap="1" align="center">
                  <AgentAvatar
                    letter={firstAgent.avatarLetter}
                    name={firstAgent.name}
                    status={firstAgent.status}
                    size="sm"
                  />
                  {assignees.length > 1 && (
                    <Text size="1" color="gray">+{assignees.length - 1}</Text>
                  )}
                </Flex>
              ) : (
                <span className={styles.emptyValue}>Unassigned</span>
              )}
            </IssueAssigneePicker>

            <IssueEstimatePicker
              value={issue.estimate}
              onChange={(estimate) => onPatch(issue.id, { estimate })}
            >
              <span className={styles.valueChip}>
                {issue.estimate == null ? "–" : `${issue.estimate} pt`}
              </span>
            </IssueEstimatePicker>

            <IssueDatePicker
              value={issue.dueDate}
              onChange={(dueDate) => onPatch(issue.id, { dueDate })}
            >
              <span className={`${styles.valueChip} ${isOverdue(issue) ? styles.overdue : ""}`}>
                <CalendarClock size={12} />
                {formatDate(issue.dueDate)}
              </span>
            </IssueDatePicker>

            {projects.length > 0 ? (
              <IssueProjectPicker
                value={issue.projectId}
                projects={projects}
                onChange={(projectId) => onPatch(issue.id, { projectId })}
              >
                <span className={styles.valueChip}>{project?.name ?? "No project"}</span>
              </IssueProjectPicker>
            ) : (
              <span />
            )}

            <DropdownMenu.Root>
              <DropdownMenu.Trigger>
                <button className={styles.iconButton} aria-label={`${issue.identifier} actions`}>
                  <MoreHorizontal size={16} />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content>
                <DropdownMenu.Item asChild>
                  <Link href={`/issues/${issue.identifier}`}>Open</Link>
                </DropdownMenu.Item>
                <DropdownMenu.Item onSelect={() => onDuplicate(issue)}>
                  <Copy size={14} /> Duplicate
                </DropdownMenu.Item>
                <DropdownMenu.Item onSelect={() => onArchive(issue, !issue.archivedAt)}>
                  <Archive size={14} /> {issue.archivedAt ? "Unarchive" : "Archive"}
                </DropdownMenu.Item>
                <DropdownMenu.Separator />
                <DropdownMenu.Item color="red" onSelect={() => onDelete(issue)}>
                  <Trash2 size={14} /> Delete
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Root>
          </div>
        )
      })}
    </div>
  )
}
