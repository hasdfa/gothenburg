"use client"

import { useMemo, useState } from "react"
import { Popover, TextField, Flex, Text, Badge } from "@radix-ui/themes"
import styles from "./pickers.module.css"

type Props = {
  value: ReadonlyArray<string>
  suggestions: string[]
  onChange: (next: string[]) => void
  disabled?: boolean
  children: React.ReactNode
}

export function IssueLabelEditor({ value, suggestions, onChange, disabled, children }: Props) {
  const [draft, setDraft] = useState("")
  const valueSet = useMemo(() => new Set(value), [value])

  const filtered = useMemo(() => {
    const q = draft.trim().toLowerCase()
    const base = suggestions.filter((s) => !valueSet.has(s))
    if (!q) return base
    return base.filter((s) => s.toLowerCase().includes(q))
  }, [draft, suggestions, valueSet])

  const exactExists =
    draft.trim().length > 0 &&
    [...value, ...suggestions].some((s) => s.toLowerCase() === draft.trim().toLowerCase())

  const add = (label: string) => {
    const trimmed = label.trim()
    if (!trimmed) return
    if (valueSet.has(trimmed)) return
    onChange([...value, trimmed])
    setDraft("")
  }

  const remove = (label: string) => {
    onChange(value.filter((l) => l !== label))
  }

  return (
    <Popover.Root>
      <Popover.Trigger disabled={disabled}>
        <button type="button" className="issue-picker-trigger" aria-label="Edit labels">
          {children}
        </button>
      </Popover.Trigger>
      <Popover.Content size="1" style={{ width: 260 }}>
        <Flex direction="column" gap="2">
          {value.length > 0 && (
            <Flex gap="1" wrap="wrap">
              {value.map((l) => (
                <Badge
                  key={l}
                  size="1"
                  variant="soft"
                  style={{ cursor: "pointer" }}
                  onClick={() => remove(l)}
                  title="Click to remove"
                >
                  {l} <span style={{ marginLeft: 4, opacity: 0.6 }}>✕</span>
                </Badge>
              ))}
            </Flex>
          )}
          <TextField.Root
            size="1"
            placeholder="Add label…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                add(draft)
              }
            }}
            autoFocus
          />
          <div className={styles.optionList}>
            {filtered.map((s) => (
              <button
                key={s}
                type="button"
                className={styles.optionRow}
                onClick={() => add(s)}
              >
                <Text size="2">{s}</Text>
              </button>
            ))}
            {draft.trim().length > 0 && !exactExists && (
              <button
                type="button"
                className={styles.optionRow}
                onClick={() => add(draft)}
              >
                <Text size="2" color="gray">+ Create &quot;{draft.trim()}&quot;</Text>
              </button>
            )}
            {filtered.length === 0 && draft.trim().length === 0 && suggestions.length === 0 && (
              <Text size="1" color="gray" style={{ padding: 8, textAlign: "center" }}>
                Type to add a label
              </Text>
            )}
          </div>
        </Flex>
      </Popover.Content>
    </Popover.Root>
  )
}
