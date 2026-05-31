"use client"

import { useMemo, useState } from "react"
import { Popover, TextField, Flex, Text } from "@radix-ui/themes"
import { BOARD_ASSIGNEE_ID, type Agent } from "@gothenburg/protocol"
import { AgentAvatar } from "../common/AgentAvatar"
import styles from "./pickers.module.css"

type Props = {
  value: ReadonlyArray<string>
  agents: Agent[]
  onChange: (next: string[]) => void
  disabled?: boolean
  children: React.ReactNode
}

export function IssueAssigneePicker({ value, agents, onChange, disabled, children }: Props) {
  const [search, setSearch] = useState("")
  const valueSet = useMemo(() => new Set(value), [value])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return agents
    return agents.filter(
      (a) => a.name.toLowerCase().includes(q) || a.role.toLowerCase().includes(q)
    )
  }, [agents, search])

  const toggle = (id: string) => {
    const next = valueSet.has(id) ? value.filter((v) => v !== id) : [...value, id]
    onChange([...next])
  }

  return (
    <Popover.Root>
      <Popover.Trigger disabled={disabled}>
        <button type="button" className="issue-picker-trigger" aria-label="Change assignees">
          {children}
        </button>
      </Popover.Trigger>
      <Popover.Content size="1" style={{ width: 280 }}>
        <Flex direction="column" gap="2">
          <TextField.Root
            size="1"
            placeholder="Search assignees…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
          />
          <div className={styles.optionList}>
            <button
              type="button"
              className={`${styles.optionRow} ${valueSet.has(BOARD_ASSIGNEE_ID) ? styles.optionRowActive : ""}`}
              onClick={() => toggle(BOARD_ASSIGNEE_ID)}
            >
              <span className={styles.checkmark}>{valueSet.has(BOARD_ASSIGNEE_ID) ? "✓" : ""}</span>
              <div className={styles.boardAvatar}>BO</div>
              <Text size="2">Board</Text>
            </button>
            {filtered.map((a) => (
              <button
                key={a.id}
                type="button"
                className={`${styles.optionRow} ${valueSet.has(a.id) ? styles.optionRowActive : ""}`}
                onClick={() => toggle(a.id)}
              >
                <span className={styles.checkmark}>{valueSet.has(a.id) ? "✓" : ""}</span>
                <AgentAvatar
                  letter={a.avatarLetter}
                  name={a.name}
                  status={a.status}
                  size="sm"
                  showStatus={false}
                />
                <Flex direction="column" align="start" style={{ minWidth: 0 }}>
                  <Text size="2" truncate>{a.name}</Text>
                  <Text size="1" color="gray" truncate>{a.role}</Text>
                </Flex>
              </button>
            ))}
            {filtered.length === 0 && (
              <Text size="1" color="gray" style={{ padding: 8, textAlign: "center" }}>
                No matches
              </Text>
            )}
          </div>
        </Flex>
      </Popover.Content>
    </Popover.Root>
  )
}
