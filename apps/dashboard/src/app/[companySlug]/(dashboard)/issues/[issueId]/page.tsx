"use client"

import { use, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Flex,
  Heading,
  Card,
  Text,
  Badge,
  Button,
  TextArea,
  Tabs,
  Select,
  DropdownMenu,
  IconButton,
} from "@radix-ui/themes"
import { BOARD_ASSIGNEE_ID } from "@gothenburg/protocol"
import { StatusBadge } from "../../../../../components/common/StatusBadge"
import { AgentAvatar } from "../../../../../components/common/AgentAvatar"
import { IssueStatusPicker } from "../../../../../components/issues/IssueStatusPicker"
import { IssuePriorityPicker } from "../../../../../components/issues/IssuePriorityPicker"
import { IssueAssigneePicker } from "../../../../../components/issues/IssueAssigneePicker"
import { IssueLabelEditor } from "../../../../../components/issues/IssueLabelEditor"
import { IssueProjectPicker } from "../../../../../components/issues/IssueProjectPicker"
import { IssueDatePicker } from "../../../../../components/issues/IssueDatePicker"
import { IssueEstimatePicker } from "../../../../../components/issues/IssueEstimatePicker"
import { IssueRelationEditor } from "../../../../../components/issues/IssueRelationEditor"
import { SubissueList } from "../../../../../components/issues/SubissueList"
import { OrchestrationPanel } from "../../../../../components/issues/OrchestrationPanel"
import { CredentialCard } from "../../../../../components/issues/CredentialCard"
import { ActivityTimeline } from "../../../../../components/issues/ActivityTimeline"
import { NUMBER_TO_STATUS } from "../../../../../components/common/issueEnums"
import { useKeyboardShortcuts } from "../../../../../lib/useKeyboardShortcuts"
import {
  useAgents,
  useIssue,
  useIssueActivity,
  useIssueRelations,
  useIssues,
  useLabels,
  useMessages,
  useMutation,
  useProjects,
  useRunEvents,
  useRuns,
} from "../../../../../lib/hooks"
import { api } from "../../../../../lib/api"
import { useCompanyHref } from "../../../../../lib/activeCompany"
import type {
  Agent,
  Issue,
  Message,
  MessageBlock,
  ToolCall,
  IssueRelationType,
} from "@gothenburg/protocol"
import styles from "./page.module.css"

type CollapsibleProps = {
  label: string
  meta?: string
  className?: string
  children: React.ReactNode
  streaming: boolean
}

function Collapsible({ label, meta, className, children, streaming }: CollapsibleProps) {
  // While streaming, force the panel open so the user sees output as it arrives.
  // Once streaming ends, snap closed by default — the user can click to re-open.
  // Tracks streaming state separately so the user can still toggle freely after collapse.
  const [userOpen, setUserOpen] = useState<boolean | null>(null)
  const [wasStreaming, setWasStreaming] = useState(streaming)

  useEffect(() => {
    if (wasStreaming && !streaming) {
      setUserOpen(null)
    }
    setWasStreaming(streaming)
  }, [streaming])

  const open = streaming ? true : userOpen ?? false

  return (
    <div className={`${styles.collapsible} ${className ?? ""}`}>
      <button
        className={styles.collapsibleHeader}
        type="button"
        onClick={() => {
          if (streaming) return
          setUserOpen(open ? false : true)
        }}
      >
        <span className={styles.collapsibleHeaderChevron}>{open ? "▾" : "▸"}</span>
        <span className={styles.collapsibleHeaderLabel}>{label}</span>
        {streaming ? (
          <span className={styles.streamingBadge}>
            <span className={styles.streamingDot} />
            streaming
          </span>
        ) : meta ? (
          <span className={styles.collapsibleHeaderMeta}>{meta}</span>
        ) : null}
      </button>
      {open && <div className={styles.collapsibleBody}>{children}</div>}
    </div>
  )
}

function formatPayload(value: unknown): string {
  if (value == null) return ""
  if (typeof value === "string") return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

function ToolBlockBody({ toolCall }: { toolCall: ToolCall | null }) {
  if (!toolCall) {
    return (
      <Text size="1" color="gray">
        Waiting for tool input…
      </Text>
    )
  }
  const inputStr = formatPayload(toolCall.input)
  const outputStr = formatPayload(toolCall.output)
  return (
    <Flex direction="column" gap="2">
      {inputStr && (
        <div>
          <Text size="1" weight="medium" color="gray">
            input
          </Text>
          <pre className={styles.toolPayload}>{inputStr}</pre>
        </div>
      )}
      {outputStr && (
        <div>
          <Text size="1" weight="medium" color="gray">
            output
          </Text>
          <pre className={styles.toolPayload}>{outputStr}</pre>
        </div>
      )}
      {toolCall.error && (
        <Text size="1" color="red">
          {toolCall.error}
        </Text>
      )}
    </Flex>
  )
}

type BlockProps = {
  block: MessageBlock
  toolCallsById: Map<string, ToolCall>
}

function Block({ block, toolCallsById }: BlockProps) {
  if (block.type === "text") {
    if (!block.content) return null
    return <div className={styles.textBlock}>{block.content}</div>
  }

  if (block.type === "thought") {
    return (
      <Collapsible
        label="Reasoning"
        className={styles.thoughtBlock}
        streaming={block.streaming}
      >
        <Text size="2" style={{ whiteSpace: "pre-wrap" }}>
          {block.content}
        </Text>
      </Collapsible>
    )
  }

  if (block.type === "tool_call") {
    const toolCall = toolCallsById.get(block.toolCallId) ?? null
    const failed = toolCall?.success === false
    const label = `Tool call · ${toolCall?.name ?? "(pending)"}`
    const meta = toolCall?.durationMs
      ? `${toolCall.durationMs}ms${failed ? " · failed" : ""}`
      : undefined
    return (
      <Collapsible
        label={label}
        meta={meta}
        className={failed ? styles.toolBlockFailed : styles.toolBlock}
        streaming={block.streaming}
      >
        <ToolBlockBody toolCall={toolCall} />
      </Collapsible>
    )
  }

  if (block.type === "plan") {
    return (
      <Collapsible
        label={`Plan · ${block.entries.length} step${block.entries.length === 1 ? "" : "s"}`}
        className={styles.planBlock}
        streaming={block.streaming}
      >
        <ul className={styles.planEntries}>
          {block.entries.map((entry, i) => (
            <li key={i}>
              <Text size="2">
                <Text weight="medium">[{entry.priority}]</Text> {entry.content}
                {entry.status ? ` (${entry.status})` : ""}
              </Text>
            </li>
          ))}
        </ul>
      </Collapsible>
    )
  }

  return null
}

function MessageBubble({ message, agents }: { message: Message; agents: Agent[] }) {
  const agent =
    message.authorType === "agent"
      ? agents.find((a) => a.id === message.authorId) ?? null
      : null

  const toolCallsById = useMemo(() => {
    const map = new Map<string, ToolCall>()
    for (const tc of message.toolCalls) map.set(tc.id, tc)
    return map
  }, [message.toolCalls])

  return (
    <div className={styles.messageBubble}>
      <Flex gap="3" align="start">
        {agent ? (
          <AgentAvatar
            letter={agent.avatarLetter}
            name={agent.name}
            status={agent.status}
            size="md"
          />
        ) : (
          <div className={styles.humanAvatar}>BO</div>
        )}
        <Flex direction="column" gap="2" className={styles.messageContent}>
          <Flex gap="2" align="center">
            <Text size="2" weight="medium">
              {agent?.name || "Board"}
            </Text>
            {agent && <StatusBadge status={agent.status} type="agent" size="1" />}
            <Text size="1" color="gray">
              {new Date(message.createdAt).toLocaleTimeString()}
            </Text>
          </Flex>
          <div className={styles.blockStack}>
            {message.blocks.length === 0 && message.content && (
              <div className={styles.textBlock}>{message.content}</div>
            )}
            {message.blocks.map((block) => (
              <Block key={block.id} block={block} toolCallsById={toolCallsById} />
            ))}
          </div>
        </Flex>
      </Flex>
    </div>
  )
}

export default function IssueDetailPage({ params }: { params: Promise<{ issueId: string }> }) {
  const { issueId } = use(params)
  const router = useRouter()
  const href = useCompanyHref()
  const { data: issue, refresh: refreshIssue } = useIssue(issueId)
  const { data: messages, refresh: refreshMessages } = useMessages(issueId)
  const { data: agents } = useAgents()
  const { data: projects } = useProjects()
  const { data: allIssues, refresh: refreshAllIssues } = useIssues({ archived: "include" })
  const { data: labels, refresh: refreshLabels } = useLabels()
  const { data: runs, refresh: refreshRuns } = useRuns({ issueId: issue?.id })
  const { data: activity, refresh: refreshActivity } = useIssueActivity(issue?.id ?? null)
  const { data: relations, refresh: refreshRelations } = useIssueRelations(issue?.id ?? null)
  const { data: subissues, refresh: refreshSubissues } = useIssues({
    parentId: issue?.id ?? "__loading__",
    archived: "include",
  })

  const [activeRunId, setActiveRunId] = useState<string | null>(null)
  const [reply, setReply] = useState("")
  const [replyTarget, setReplyTarget] = useState<string>("")
  const [starting, setStarting] = useState(false)
  const [edit, setEdit] = useState<{ field: "title" | "description"; draft: string } | null>(null)

  const updateMutation = useMutation((args: { id: string; patch: Partial<Issue> }) =>
    api.issues.update(args.id, args.patch)
  )
  const deleteMutation = useMutation((id: string) => api.issues.delete(id))
  const duplicateMutation = useMutation((id: string) => api.issues.duplicate(id))
  const relationMutation = useMutation((args: { type: IssueRelationType; issueId: string }) =>
    api.issues.addRelation(issue!.id, args)
  )
  const relationDeleteMutation = useMutation((relationId: string) =>
    api.issues.deleteRelation(issue!.id, relationId)
  )

  const onPatch = async (patch: Partial<Issue>) => {
    if (!issue) return
    try {
      await updateMutation.mutate({ id: issue.id, patch })
      refreshIssue()
      refreshAllIssues()
      refreshActivity()
      if (patch.labels) refreshLabels()
    } catch (err) {
      console.error("update failed", err)
    }
  }

  const onDelete = async () => {
    if (!issue) return
    if (!confirm(`Delete ${issue.identifier}? This cannot be undone.`)) return
    try {
      await deleteMutation.mutate(issue.id)
      router.push(href("/issues"))
    } catch (err) {
      console.error("delete failed", err)
    }
  }

  const onDuplicate = async () => {
    if (!issue) return
    const created = await duplicateMutation.mutate(issue.id)
    router.push(href(`/issues/${created.identifier}`))
  }

  const onArchive = async () => {
    if (!issue) return
    await onPatch({ archivedAt: issue.archivedAt ? null : new Date().toISOString() })
  }

  const onCreateSubissue = async (title: string) => {
    if (!issue) return
    await api.issues.create({
      title,
      parentId: issue.id,
      status: "backlog",
      priority: "medium",
    })
    refreshSubissues()
    refreshAllIssues()
    refreshActivity()
  }

  const onUnlinkSubissue = async (child: Issue) => {
    await api.issues.update(child.id, { parentId: null })
    refreshSubissues()
    refreshAllIssues()
    refreshActivity()
  }

  const onAddRelation = async (type: IssueRelationType, relatedIssueId: string) => {
    await relationMutation.mutate({ type, issueId: relatedIssueId })
    refreshRelations()
    refreshActivity()
  }

  const onRemoveRelation = async (relationId: string) => {
    await relationDeleteMutation.mutate(relationId)
    refreshRelations()
    refreshActivity()
  }

  const latestRun = !runs || runs.length === 0
    ? null
    : runs.find((r) => r.status === "running") ?? runs[0]

  useEffect(() => {
    if (latestRun?.status === "running") {
      setActiveRunId(latestRun.id)
    } else {
      setActiveRunId(null)
    }
  }, [latestRun?.id, latestRun?.status])

  const events = useRunEvents(activeRunId)
  useEffect(() => {
    if (events.length === 0) return
    refreshMessages()
    const last = events[events.length - 1]
    if (last.type === "run_completed" || last.type === "run_failed") {
      refreshRuns()
      refreshIssue()
      refreshActivity()
      setActiveRunId(null)
    }
  }, [events])

  // Pre-pick the first agent assignee so the user doesn't re-pick it after
  // each navigation; falls back to Board when the issue has no agent assignees.
  const firstAgentAssigneeId = useMemo(() => {
    if (!issue) return null
    return (
      issue.assigneeIds.find(
        (id) => id !== BOARD_ASSIGNEE_ID && agents?.some((a) => a.id === id)
      ) ?? null
    )
  }, [issue, agents])

  useEffect(() => {
    setReplyTarget(firstAgentAssigneeId ?? BOARD_ASSIGNEE_ID)
  }, [firstAgentAssigneeId])

  useKeyboardShortcuts(
    Object.keys(NUMBER_TO_STATUS).map((k) => ({
      key: k,
      handler: () => {
        if (!issue) return
        const next = NUMBER_TO_STATUS[k]
        if (next && next !== issue.status) void onPatch({ status: next })
      },
    })),
    edit === null
  )

  if (!issue) {
    return (
      <div className={styles.page}>
        <Text>{messages === null ? "Loading..." : "Issue not found"}</Text>
      </div>
    )
  }

  const agentAssignees = issue.assigneeIds
    .map((id) => agents?.find((a) => a.id === id))
    .filter((a): a is Agent => Boolean(a))
  const boardAssigned = issue.assigneeIds.includes(BOARD_ASSIGNEE_ID)

  const project = issue.projectId
    ? projects?.find((p) => p.id === issue.projectId) ?? null
    : null

  const handleStartRun = async () => {
    const targetAgentId = firstAgentAssigneeId
    if (!targetAgentId) {
      alert("Issue has no agent assignee. Pick one first.")
      return
    }
    setStarting(true)
    try {
      const run = await api.runs.start(targetAgentId, {
        issueId: issue.id,
        prompt: "Please work on this issue.",
      })
      setActiveRunId(run.id)
      refreshRuns()
    } catch (err) {
      alert(`Failed to start run: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setStarting(false)
    }
  }

  const handleCancelRun = async () => {
    if (!activeRunId) return
    await api.runs.cancel(activeRunId)
    setActiveRunId(null)
    refreshRuns()
    refreshIssue()
  }

  const handleSendReply = async () => {
    if (!reply.trim()) return
    const target = replyTarget || firstAgentAssigneeId || BOARD_ASSIGNEE_ID
    await api.issues.addMessage(issue.id, {
      authorId: BOARD_ASSIGNEE_ID,
      authorType: "human",
      content: reply,
      targetAssigneeId: target,
    })
    setReply("")
    refreshMessages()
    if (target !== BOARD_ASSIGNEE_ID && !issue.assigneeIds.includes(target)) {
      refreshIssue()
      refreshRuns()
    }
  }

  const startEditing = (field: "title" | "description") =>
    setEdit({ field, draft: field === "title" ? issue.title : issue.description })
  const cancelEditing = () => setEdit(null)
  const updateDraft = (draft: string) => setEdit((e) => (e ? { ...e, draft } : e))

  const saveEdit = async () => {
    if (!edit) return
    if (edit.field === "title") {
      const next = edit.draft.trim()
      if (next && next !== issue.title) await onPatch({ title: next })
    } else if (edit.draft !== issue.description) {
      await onPatch({ description: edit.draft })
    }
    setEdit(null)
  }

  return (
    <div className={styles.page}>
      <Flex justify="between" align="center" mb="2">
        <Flex gap="3" align="center">
          <Link href={href("/issues")} className={styles.breadcrumb}>
            Issues
          </Link>
          <Text color="gray">/</Text>
          <Text>{issue.identifier}</Text>
        </Flex>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            <IconButton variant="ghost" color="gray" size="2" aria-label="Issue actions">
              ⋯
            </IconButton>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content>
            <DropdownMenu.Item onSelect={() => startEditing("title")}>Edit title</DropdownMenu.Item>
            <DropdownMenu.Item onSelect={() => startEditing("description")}>
              Edit description
            </DropdownMenu.Item>
            <DropdownMenu.Item onSelect={onDuplicate}>Duplicate issue</DropdownMenu.Item>
            <DropdownMenu.Item onSelect={onArchive}>
              {issue.archivedAt ? "Unarchive issue" : "Archive issue"}
            </DropdownMenu.Item>
            <DropdownMenu.Separator />
            <DropdownMenu.Item color="red" onSelect={onDelete}>
              Delete issue
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Root>
      </Flex>

      <div className={styles.layout}>
        <div className={styles.mainColumn}>
          <Flex gap="3" align="center" mb="3">
            <IssueStatusPicker
              value={issue.status}
              onChange={(status) => onPatch({ status })}
            >
              <StatusBadge status={issue.status} type="issue" />
            </IssueStatusPicker>
            <Text size="1" color="gray">
              {issue.identifier}
            </Text>
            {latestRun?.status === "running" && (
              <Badge size="1" color="green">
                Run live
              </Badge>
            )}
            {issue.archivedAt && (
              <Badge size="1" color="gray">
                Archived
              </Badge>
            )}
          </Flex>

          {edit?.field === "title" ? (
            <TextArea
              value={edit.draft}
              onChange={(e) => updateDraft(e.target.value)}
              onBlur={saveEdit}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault()
                  void saveEdit()
                } else if (e.key === "Escape") {
                  cancelEditing()
                }
              }}
              autoFocus
              rows={1}
              className={styles.titleEditor}
            />
          ) : (
            <Heading
              size="5"
              mb="3"
              className={styles.editableHeading}
              onClick={() => startEditing("title")}
              title="Click to edit"
            >
              {issue.title}
            </Heading>
          )}

          {edit?.field === "description" ? (
            <Flex direction="column" gap="2" mb="3">
              <TextArea
                value={edit.draft}
                onChange={(e) => updateDraft(e.target.value)}
                rows={6}
                autoFocus
              />
              <Flex gap="2" justify="end">
                <Button size="1" variant="soft" color="gray" onClick={cancelEditing}>
                  Cancel
                </Button>
                <Button size="1" onClick={saveEdit}>
                  Save
                </Button>
              </Flex>
            </Flex>
          ) : (
            <Text
              as="p"
              size="2"
              color="gray"
              className={`${styles.description} ${styles.editableBody}`}
              onClick={() => startEditing("description")}
              style={{ whiteSpace: "pre-wrap" }}
              title="Click to edit"
            >
              {issue.description || (
                <Text size="2" color="gray" style={{ fontStyle: "italic" }}>
                  Click to add a description…
                </Text>
              )}
            </Text>
          )}

          <Flex gap="2" mb="3" mt="3">
            {latestRun?.status === "running" ? (
              <Button color="red" onClick={handleCancelRun}>
                Cancel run
              </Button>
            ) : (
              <Button onClick={handleStartRun} disabled={starting || !firstAgentAssigneeId}>
                {starting ? "Starting…" : "▶ Run agent"}
              </Button>
            )}
            {!firstAgentAssigneeId && (
              <Text size="1" color="gray">
                Assign an employee to enable runs
              </Text>
            )}
          </Flex>

          <CredentialCard
            issue={issue}
            onSubmitted={() => {
              refreshIssue()
              refreshActivity()
            }}
          />

          <OrchestrationPanel issue={issue} />

          <div className={styles.workGraph}>
            <div>
              <Heading size="3" mb="2">Subissues</Heading>
              <SubissueList
                parent={issue}
                subissues={subissues ?? []}
                onCreate={(title) => void onCreateSubissue(title)}
                onUnlink={(child) => void onUnlinkSubissue(child)}
              />
            </div>
            <div>
              <Heading size="3" mb="2">Relations</Heading>
              <IssueRelationEditor
                issue={issue}
                issues={(allIssues ?? []).filter((candidate) => candidate.id !== issue.id)}
                relations={relations ?? []}
                onAdd={(type, relatedIssueId) => void onAddRelation(type, relatedIssueId)}
                onRemove={(relationId) => void onRemoveRelation(relationId)}
              />
            </div>
          </div>

          <Tabs.Root defaultValue="chat" className={styles.tabs}>
            <Tabs.List>
              <Tabs.Trigger value="chat">Chat</Tabs.Trigger>
              <Tabs.Trigger value="runs">Runs ({runs?.length ?? 0})</Tabs.Trigger>
              <Tabs.Trigger value="activity">Activity</Tabs.Trigger>
            </Tabs.List>

            <Tabs.Content value="chat" className={styles.tabContent}>
              <div className={styles.chatContainer}>
                <div className={styles.messageList}>
                  {(messages ?? []).map((msg) => (
                    <MessageBubble key={msg.id} message={msg} agents={agents ?? []} />
                  ))}
                </div>

                <div className={styles.replyBox}>
                  <TextArea
                    placeholder="Reply..."
                    className={styles.replyInput}
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                        e.preventDefault()
                        void handleSendReply()
                      }
                    }}
                  />
                  <Flex justify="between" align="center" mt="2" gap="2">
                    <Flex gap="2" align="center">
                      <Text size="1" color="gray">For:</Text>
                      <Select.Root value={replyTarget} onValueChange={setReplyTarget}>
                        <Select.Trigger />
                        <Select.Content>
                          <Select.Group>
                            <Select.Label>Existing assignees</Select.Label>
                            {agentAssignees.map((a) => (
                              <Select.Item key={a.id} value={a.id}>
                                {a.name} ({a.role})
                              </Select.Item>
                            ))}
                            <Select.Item value={BOARD_ASSIGNEE_ID}>
                              Board {boardAssigned ? "" : "(will be added)"}
                            </Select.Item>
                          </Select.Group>
                          {(agents ?? []).some(
                            (a) => !issue.assigneeIds.includes(a.id)
                          ) && (
                            <Select.Group>
                              <Select.Label>Add another employee</Select.Label>
                              {(agents ?? [])
                                .filter((a) => !issue.assigneeIds.includes(a.id))
                                .map((a) => (
                                  <Select.Item key={a.id} value={a.id}>
                                    {a.name} ({a.role}) — will be added
                                  </Select.Item>
                                ))}
                            </Select.Group>
                          )}
                        </Select.Content>
                      </Select.Root>
                    </Flex>
                    <Button size="2" onClick={handleSendReply} disabled={!reply.trim()}>
                      Send
                    </Button>
                  </Flex>
                </div>
              </div>
            </Tabs.Content>

            <Tabs.Content value="runs" className={styles.tabContent}>
              <Flex direction="column" gap="2">
                {(runs ?? []).map((run) => (
                  <Card key={run.id}>
                    <Flex justify="between" align="center">
                      <Flex direction="column" gap="1">
                        <Flex gap="2" align="center">
                          <Badge color={run.status === "running" ? "green" : run.status === "failed" ? "red" : "gray"}>
                            {run.status}
                          </Badge>
                          <Text size="2">#{run.id.slice(-6)}</Text>
                        </Flex>
                        <Text size="1" color="gray">
                          {run.toolCallCount} tool calls · started{" "}
                          {new Date(run.startedAt).toLocaleString()}
                          {run.errorMessage && ` · ${run.errorMessage}`}
                        </Text>
                      </Flex>
                    </Flex>
                  </Card>
                ))}
                {(runs ?? []).length === 0 && (
                  <Text size="2" color="gray">No runs yet</Text>
                )}
              </Flex>
            </Tabs.Content>

            <Tabs.Content value="activity" className={styles.tabContent}>
              <ActivityTimeline entries={activity ?? []} loading={activity === null} />
            </Tabs.Content>
          </Tabs.Root>
        </div>

        <div className={styles.sidebar}>
          <Card className={styles.propertiesCard}>
            <Text size="2" weight="medium" mb="3" as="div">
              Properties
            </Text>

            <div className={styles.propertyList}>
              <PropertyRow label="Status">
                <IssueStatusPicker
                  value={issue.status}
                  onChange={(status) => onPatch({ status })}
                >
                  <StatusBadge status={issue.status} type="issue" />
                </IssueStatusPicker>
              </PropertyRow>

              <PropertyRow label="Priority">
                <IssuePriorityPicker
                  value={issue.priority}
                  onChange={(priority) => onPatch({ priority })}
                >
                  <StatusBadge status={issue.priority} type="priority" />
                </IssuePriorityPicker>
              </PropertyRow>

              <PropertyRow label="Assignees">
                <IssueAssigneePicker
                  value={issue.assigneeIds}
                  agents={agents ?? []}
                  onChange={(assigneeIds) => onPatch({ assigneeIds })}
                >
                  <Flex direction="column" gap="2" align="start">
                    {agentAssignees.length === 0 && !boardAssigned ? (
                      <Text size="2" color="gray">+ Assign</Text>
                    ) : (
                      <>
                        {agentAssignees.map((a) => (
                          <Flex key={a.id} gap="2" align="center">
                            <AgentAvatar
                              letter={a.avatarLetter}
                              name={a.name}
                              status={a.status}
                              size="sm"
                            />
                            <Text size="2">{a.name}</Text>
                          </Flex>
                        ))}
                        {boardAssigned && (
                          <Flex gap="2" align="center">
                            <div className={styles.humanAvatar}>BO</div>
                            <Text size="2">Board</Text>
                          </Flex>
                        )}
                      </>
                    )}
                  </Flex>
                </IssueAssigneePicker>
              </PropertyRow>

              <PropertyRow label="Project">
                <IssueProjectPicker
                  value={issue.projectId}
                  projects={projects ?? []}
                  onChange={(projectId) => onPatch({ projectId })}
                >
                  <Text size="2" color={project ? undefined : "gray"}>
                    {project?.name ?? "No project"}
                  </Text>
                </IssueProjectPicker>
              </PropertyRow>

              <PropertyRow label="Labels">
                <IssueLabelEditor
                  value={issue.labels}
                  suggestions={labels ?? []}
                  onChange={(next) => onPatch({ labels: next })}
                >
                  <Flex gap="1" wrap="wrap" align="center">
                    {issue.labels.length > 0 ? (
                      issue.labels.map((label) => (
                        <Badge key={label} size="1" variant="outline">
                          {label}
                        </Badge>
                      ))
                    ) : (
                      <Text size="2" color="gray">+ Add labels</Text>
                    )}
                  </Flex>
                </IssueLabelEditor>
              </PropertyRow>

              <PropertyRow label="Estimate">
                <IssueEstimatePicker
                  value={issue.estimate}
                  onChange={(estimate) => onPatch({ estimate })}
                >
                  <Text size="2" color={issue.estimate == null ? "gray" : undefined}>
                    {issue.estimate == null ? "No estimate" : `${issue.estimate} points`}
                  </Text>
                </IssueEstimatePicker>
              </PropertyRow>

              <PropertyRow label="Due">
                <IssueDatePicker
                  value={issue.dueDate}
                  onChange={(dueDate) => onPatch({ dueDate })}
                >
                  <Text size="2" color={issue.dueDate ? undefined : "gray"}>
                    {issue.dueDate ?? "No due date"}
                  </Text>
                </IssueDatePicker>
              </PropertyRow>

              <PropertyRow label="Parent">
                <Select.Root
                  value={issue.parentId ?? "none"}
                  onValueChange={(parentId) =>
                    onPatch({ parentId: parentId === "none" ? null : parentId })
                  }
                >
                  <Select.Trigger variant="ghost" />
                  <Select.Content>
                    <Select.Item value="none">No parent</Select.Item>
                    {(allIssues ?? [])
                      .filter((candidate) => candidate.id !== issue.id)
                      .map((candidate) => (
                        <Select.Item key={candidate.id} value={candidate.id}>
                          {candidate.identifier} · {candidate.title}
                        </Select.Item>
                      ))}
                  </Select.Content>
                </Select.Root>
              </PropertyRow>

              <PropertyRow label="Archive">
                <Button size="1" variant="soft" color="gray" onClick={onArchive}>
                  {issue.archivedAt ? "Unarchive" : "Archive"}
                </Button>
              </PropertyRow>

              <div className={styles.property}>
                <Text size="1" color="gray">Created</Text>
                <Text size="2">{new Date(issue.createdAt).toLocaleDateString()}</Text>
              </div>
              {issue.startedAt && (
                <div className={styles.property}>
                  <Text size="1" color="gray">Started</Text>
                  <Text size="2">{new Date(issue.startedAt).toLocaleString()}</Text>
                </div>
              )}
              {issue.completedAt && (
                <div className={styles.property}>
                  <Text size="1" color="gray">Completed</Text>
                  <Text size="2">{new Date(issue.completedAt).toLocaleString()}</Text>
                </div>
              )}
              {issue.cancelledAt && (
                <div className={styles.property}>
                  <Text size="1" color="gray">Cancelled</Text>
                  <Text size="2">{new Date(issue.cancelledAt).toLocaleString()}</Text>
                </div>
              )}
              <div className={styles.property}>
                <Text size="1" color="gray">Updated</Text>
                <Text size="2">{new Date(issue.updatedAt).toLocaleString()}</Text>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}

function PropertyRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={styles.property}>
      <Text size="1" color="gray">{label}</Text>
      <div className={styles.propertyValue}>{children}</div>
    </div>
  )
}
