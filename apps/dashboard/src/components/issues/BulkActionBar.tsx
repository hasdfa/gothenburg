"use client"

import { Button, DropdownMenu, Flex, Text, Badge } from "@radix-ui/themes"
import type { Agent, Issue, IssueStatus, Priority, Project } from "@gothenburg/protocol"
import { IssueAssigneePicker } from "./IssueAssigneePicker"
import { IssueLabelEditor } from "./IssueLabelEditor"
import { IssueProjectPicker } from "./IssueProjectPicker"
import { IssuePriorityPicker } from "./IssuePriorityPicker"
import { IssueStatusPicker } from "./IssueStatusPicker"
import styles from "./BulkActionBar.module.css"

type BulkPatch = {
  patch?: Partial<Issue>
  addAssigneeIds?: string[]
  removeAssigneeIds?: string[]
  addLabels?: string[]
  removeLabels?: string[]
  archive?: boolean
}

type Props = {
  selectedIssues: Issue[]
  agents: Agent[]
  projects: Project[]
  labels: string[]
  pending?: boolean
  onBulkUpdate: (input: BulkPatch) => void
  onClear: () => void
  onDelete: () => void
}

export function BulkActionBar({
  selectedIssues,
  agents,
  projects,
  labels,
  pending,
  onBulkUpdate,
  onClear,
  onDelete,
}: Props) {
  if (selectedIssues.length === 0) return null
  const count = selectedIssues.length

  return (
    <div className={styles.bar}>
      <Flex gap="2" align="center" wrap="wrap">
        <Badge color="iris" size="2">
          {count} selected
        </Badge>

        <IssueStatusPicker
          value={selectedIssues[0]?.status ?? "backlog"}
          onChange={(status: IssueStatus) => onBulkUpdate({ patch: { status } })}
          disabled={pending}
        >
          <span className={styles.bulkTrigger}>Status</span>
        </IssueStatusPicker>

        <IssuePriorityPicker
          value={selectedIssues[0]?.priority ?? "medium"}
          onChange={(priority: Priority) => onBulkUpdate({ patch: { priority } })}
          disabled={pending}
        >
          <span className={styles.bulkTrigger}>Priority</span>
        </IssuePriorityPicker>

        <IssueAssigneePicker
          value={[]}
          agents={agents}
          onChange={(addAssigneeIds) => addAssigneeIds.length && onBulkUpdate({ addAssigneeIds })}
          disabled={pending}
        >
          <span className={styles.bulkTrigger}>Assign</span>
        </IssueAssigneePicker>

        {projects.length > 0 && (
          <IssueProjectPicker
            value={null}
            projects={projects}
            onChange={(projectId) => onBulkUpdate({ patch: { projectId } })}
            disabled={pending}
          >
            <span className={styles.bulkTrigger}>Project</span>
          </IssueProjectPicker>
        )}

        <IssueLabelEditor
          value={[]}
          suggestions={labels}
          onChange={(addLabels) => addLabels.length && onBulkUpdate({ addLabels })}
          disabled={pending}
        >
          <span className={styles.bulkTrigger}>Labels</span>
        </IssueLabelEditor>

        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            <Button size="1" variant="soft" color="gray">
              More
              <DropdownMenu.TriggerIcon />
            </Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content>
            <DropdownMenu.Item onSelect={() => onBulkUpdate({ archive: true })}>
              Archive
            </DropdownMenu.Item>
            <DropdownMenu.Item onSelect={() => onBulkUpdate({ archive: false })}>
              Unarchive
            </DropdownMenu.Item>
            <DropdownMenu.Separator />
            <DropdownMenu.Item color="red" onSelect={onDelete}>
              Delete
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Root>

        <Button size="1" variant="ghost" color="gray" onClick={onClear}>
          Clear
        </Button>

        <Text size="1" color="gray" className={styles.hint}>
          x toggles selection
        </Text>
      </Flex>
    </div>
  )
}
