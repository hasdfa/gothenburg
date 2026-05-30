"use client"

import { Dialog, Flex, Text, TextField, Button } from "@radix-ui/themes"
import {
  Archive,
  CheckCircle2,
  CircleDot,
  Columns3,
  FilterX,
  Inbox,
  List,
  PanelRightOpen,
  Plus,
  Search,
  Trash2,
  UserRound,
  XCircle,
} from "lucide-react"
import { useMemo, useState } from "react"
import type { IssueStatus } from "@gothenburg/protocol"
import styles from "./IssueCommandDialog.module.css"

type Command = {
  id: string
  label: string
  detail?: string
  icon: React.ReactNode
  danger?: boolean
  run: () => void
}

type Props = {
  open: boolean
  selectedCount: number
  selectedIssueLabel?: string
  onOpenChange: (open: boolean) => void
  onCreate: () => void
  onViewList: () => void
  onViewBoard: () => void
  onQuickRunning: () => void
  onQuickBlocked: () => void
  onQuickArchived: () => void
  onClearFilters: () => void
  onOpenSelected: () => void
  onAssignBoard: () => void
  onMarkSelectedStatus: (status: IssueStatus) => void
  onArchiveSelected: () => void
  onDeleteSelected: () => void
}

const statusCommands: Array<{ status: IssueStatus; label: string; icon: React.ReactNode }> = [
  { status: "todo", label: "Move selected to Todo", icon: <Inbox size={16} /> },
  { status: "in_progress", label: "Move selected to In Progress", icon: <CircleDot size={16} /> },
  { status: "in_review", label: "Move selected to In Review", icon: <Search size={16} /> },
  { status: "done", label: "Move selected to Done", icon: <CheckCircle2 size={16} /> },
  { status: "cancelled", label: "Cancel selected", icon: <XCircle size={16} /> },
]

export function IssueCommandDialog({
  open,
  selectedCount,
  selectedIssueLabel,
  onOpenChange,
  onCreate,
  onViewList,
  onViewBoard,
  onQuickRunning,
  onQuickBlocked,
  onQuickArchived,
  onClearFilters,
  onOpenSelected,
  onAssignBoard,
  onMarkSelectedStatus,
  onArchiveSelected,
  onDeleteSelected,
}: Props) {
  const [query, setQuery] = useState("")
  const commands = useMemo<Command[]>(
    () => {
      const list: Command[] = [
        {
          id: "create",
          label: "Create issue",
          detail: "Open the issue composer",
          icon: <Plus size={16} />,
          run: onCreate,
        },
        {
          id: "list",
          label: "Switch to list",
          detail: "Dense table view",
          icon: <List size={16} />,
          run: onViewList,
        },
        {
          id: "board",
          label: "Switch to board",
          detail: "Ranked status columns",
          icon: <Columns3 size={16} />,
          run: onViewBoard,
        },
        {
          id: "running",
          label: "Show running issues",
          detail: "Issues with live agent runs",
          icon: <Search size={16} />,
          run: onQuickRunning,
        },
        {
          id: "blocked",
          label: "Show blocked issues",
          detail: "Issues waiting on dependencies",
          icon: <CircleDot size={16} />,
          run: onQuickBlocked,
        },
        {
          id: "archived-view",
          label: "Show archived issues",
          detail: "Review hidden issues",
          icon: <Archive size={16} />,
          run: onQuickArchived,
        },
        {
          id: "clear-filters",
          label: "Clear filters",
          detail: "Reset this issue view",
          icon: <FilterX size={16} />,
          run: onClearFilters,
        },
      ]

      if (selectedCount > 0) {
        list.push(
          {
            id: "open-selected",
            label: "Open selected issue",
            detail: selectedIssueLabel ?? `${selectedCount} selected`,
            icon: <PanelRightOpen size={16} />,
            run: onOpenSelected,
          },
          {
            id: "assign-board",
            label: "Assign selected to Board",
            detail: `${selectedCount} selected`,
            icon: <UserRound size={16} />,
            run: onAssignBoard,
          },
          ...statusCommands.map((command) => ({
            id: `status-${command.status}`,
            label: command.label,
            detail: `${selectedCount} selected`,
            icon: command.icon,
            run: () => onMarkSelectedStatus(command.status),
          })),
          {
            id: "archive",
            label: "Archive selected",
            detail: `${selectedCount} selected`,
            icon: <Archive size={16} />,
            run: onArchiveSelected,
          },
          {
            id: "delete",
            label: "Delete selected",
            detail: `${selectedCount} selected`,
            icon: <Trash2 size={16} />,
            danger: true,
            run: onDeleteSelected,
          }
        )
      }

      return list
    },
    [
      onArchiveSelected,
      onAssignBoard,
      onClearFilters,
      onCreate,
      onDeleteSelected,
      onMarkSelectedStatus,
      onOpenSelected,
      onQuickArchived,
      onQuickBlocked,
      onQuickRunning,
      onViewBoard,
      onViewList,
      selectedCount,
      selectedIssueLabel,
    ]
  )
  const filtered = commands.filter((command) => {
    const q = query.trim().toLowerCase()
    return !q || command.label.toLowerCase().includes(q) || command.detail?.toLowerCase().includes(q)
  })

  const runCommand = (command: Command) => {
    command.run()
    onOpenChange(false)
    setQuery("")
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className={styles.content}>
        <Dialog.Title>Command</Dialog.Title>
        <TextField.Root
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search actions..."
        />
        <Flex direction="column" gap="1" mt="3">
          {filtered.map((command) => (
            <button
              key={command.id}
              className={`${styles.command} ${command.danger ? styles.danger : ""}`}
              onClick={() => runCommand(command)}
            >
              <span className={styles.icon}>{command.icon}</span>
              <span className={styles.copy}>
                <Text size="2" weight="medium">{command.label}</Text>
                {command.detail && <Text size="1" color="gray">{command.detail}</Text>}
              </span>
            </button>
          ))}
          {filtered.length === 0 && (
            <div className={styles.empty}>
              <Text size="2" color="gray" align="center">
                No commands
              </Text>
            </div>
          )}
        </Flex>
        <Flex justify="end" mt="3">
          <Button size="1" variant="soft" color="gray" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </Flex>
      </Dialog.Content>
    </Dialog.Root>
  )
}
