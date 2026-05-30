"use client"

import Link from "next/link"
import {
  DndContext,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core"
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { Badge, Flex, Text } from "@radix-ui/themes"
import { CalendarClock, GripVertical } from "lucide-react"
import type { Agent, Issue, IssueStatus } from "@gothenburg/protocol"
import { AgentAvatar } from "../common/AgentAvatar"
import { StatusBadge } from "../common/StatusBadge"
import { ACTIVE_STATUSES } from "../common/issueEnums"
import styles from "./IssueBoardView.module.css"

type Props = {
  issues: Issue[]
  agents: Agent[]
  onReorder: (status: IssueStatus, orderedIssueIds: string[]) => void
  /** issueId → identifiers of the issues blocking it (DAG edges). */
  blockedBy?: Record<string, string[]>
}

function statusFromColumnId(id: string): IssueStatus | null {
  if (!id.startsWith("column-")) return null
  const value = id.slice("column-".length) as IssueStatus
  return (ACTIVE_STATUSES as ReadonlyArray<string>).includes(value) ? value : null
}

function BoardColumn({
  status,
  issues,
  agents,
  blockedBy,
}: {
  status: IssueStatus
  issues: Issue[]
  agents: Agent[]
  blockedBy: Record<string, string[]>
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `column-${status}` })
  return (
    <section ref={setNodeRef} className={`${styles.column} ${isOver ? styles.columnOver : ""}`}>
      <Flex justify="between" align="center" className={styles.columnHeader}>
        <StatusBadge status={status} type="issue" />
        <Text size="1" color="gray">{issues.length}</Text>
      </Flex>
      <SortableContext items={issues.map((issue) => issue.id)} strategy={verticalListSortingStrategy}>
        <div className={styles.cardStack}>
          {issues.map((issue) => (
            <BoardCard key={issue.id} issue={issue} agents={agents} blockers={blockedBy[issue.id] ?? []} />
          ))}
          {issues.length === 0 && <div className={styles.emptyColumn}>Drop issues here</div>}
        </div>
      </SortableContext>
    </section>
  )
}

function BoardCard({ issue, agents, blockers }: { issue: Issue; agents: Agent[]; blockers: string[] }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: issue.id })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }
  const firstAgent =
    issue.assigneeIds
      .map((id) => agents.find((agent) => agent.id === id))
      .find((agent): agent is Agent => Boolean(agent)) ?? null
  return (
    <article
      ref={setNodeRef}
      style={style}
      className={`${styles.card} ${isDragging ? styles.dragging : ""}`}
    >
      <button className={styles.dragHandle} {...attributes} {...listeners} aria-label="Drag issue">
        <GripVertical size={14} />
      </button>
      <Link href={`/issues/${issue.identifier}`} className={styles.cardLink}>
        <Text size="2" weight="medium" className={styles.cardTitle}>
          {issue.title}
        </Text>
        <Flex gap="2" align="center" wrap="wrap">
          <Text size="1" color="gray" className={styles.identifier}>
            {issue.identifier}
          </Text>
          <StatusBadge status={issue.priority} type="priority" />
          {blockers.length > 0 && (
            <Badge size="1" color="orange" title={`Blocked by ${blockers.join(", ")}`}>
              ⛓ blocked by {blockers.slice(0, 2).join(", ")}
              {blockers.length > 2 ? ` +${blockers.length - 2}` : ""}
            </Badge>
          )}
          {issue.estimate != null && <Badge size="1" color="gray">{issue.estimate} pt</Badge>}
          {issue.dueDate && (
            <Badge size="1" color="gray">
              <CalendarClock size={10} /> {issue.dueDate.slice(5)}
            </Badge>
          )}
        </Flex>
        <Flex justify="between" align="center" mt="2">
          <Flex gap="1" wrap="wrap">
            {issue.labels.slice(0, 2).map((label) => (
              <Badge key={label} size="1" variant="outline" color="gray">
                {label}
              </Badge>
            ))}
          </Flex>
          {firstAgent && (
            <AgentAvatar
              letter={firstAgent.avatarLetter}
              name={firstAgent.name}
              status={firstAgent.status}
              size="sm"
              showStatus={firstAgent.status === "running"}
            />
          )}
        </Flex>
      </Link>
    </article>
  )
}

export function IssueBoardView({ issues, agents, onReorder, blockedBy = {} }: Props) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  const sorted = [...issues].sort((a, b) => a.rank - b.rank || a.createdAt.localeCompare(b.createdAt))
  const byStatus = ACTIVE_STATUSES.reduce((acc, status) => {
    acc[status] = sorted.filter((issue) => issue.status === status)
    return acc
  }, {} as Record<IssueStatus, Issue[]>)
  const issueById = new Map(issues.map((issue) => [issue.id, issue]))

  const handleDragEnd = (event: DragEndEvent) => {
    const activeIssue = issueById.get(String(event.active.id))
    if (!activeIssue || !event.over) return
    const overId = String(event.over.id)
    const overIssue = issueById.get(overId)
    const targetStatus = overIssue?.status ?? statusFromColumnId(overId) ?? activeIssue.status
    const targetIssues = byStatus[targetStatus].filter((issue) => issue.id !== activeIssue.id)
    const nextTargetIssues = [...targetIssues]

    if (overIssue) {
      const overIndex = nextTargetIssues.findIndex((issue) => issue.id === overIssue.id)
      const insertAt = overIndex < 0 ? nextTargetIssues.length : overIndex
      nextTargetIssues.splice(insertAt, 0, { ...activeIssue, status: targetStatus })
    } else {
      nextTargetIssues.push({ ...activeIssue, status: targetStatus })
    }

    if (activeIssue.status === targetStatus && overIssue) {
      const currentIds = byStatus[targetStatus].map((issue) => issue.id)
      const from = currentIds.indexOf(activeIssue.id)
      const to = currentIds.indexOf(overIssue.id)
      if (from >= 0 && to >= 0) {
        onReorder(targetStatus, arrayMove(currentIds, from, to))
        return
      }
    }

    onReorder(targetStatus, nextTargetIssues.map((issue) => issue.id))
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCorners} onDragEnd={handleDragEnd}>
      <div className={styles.board}>
        {ACTIVE_STATUSES.map((status) => (
          <BoardColumn
            key={status}
            status={status}
            issues={byStatus[status]}
            agents={agents}
            blockedBy={blockedBy}
          />
        ))}
      </div>
    </DndContext>
  )
}
