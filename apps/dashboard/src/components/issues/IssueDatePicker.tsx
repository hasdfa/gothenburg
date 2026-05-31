"use client"

import { Popover, Flex, Text, TextField, Button } from "@radix-ui/themes"
import { useState } from "react"

type Props = {
  value: string | null
  onChange: (next: string | null) => void
  disabled?: boolean
  children: React.ReactNode
}

const today = () => new Date().toISOString().slice(0, 10)
const addDays = (days: number) => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

export function IssueDatePicker({ value, onChange, disabled, children }: Props) {
  const [draft, setDraft] = useState(value ?? "")

  return (
    <Popover.Root>
      <Popover.Trigger disabled={disabled}>
        <button type="button" className="issue-picker-trigger" aria-label="Set due date">
          {children}
        </button>
      </Popover.Trigger>
      <Popover.Content size="1" style={{ width: 260 }}>
        <Flex direction="column" gap="3">
          <Text size="1" color="gray">
            Due date
          </Text>
          <TextField.Root
            type="date"
            size="2"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <Flex gap="2" wrap="wrap">
            <Button size="1" variant="soft" color="gray" onClick={() => { setDraft(today()); onChange(today()) }}>
              Today
            </Button>
            <Button size="1" variant="soft" color="gray" onClick={() => { const next = addDays(1); setDraft(next); onChange(next) }}>
              Tomorrow
            </Button>
            <Button size="1" variant="soft" color="gray" onClick={() => { const next = addDays(7); setDraft(next); onChange(next) }}>
              Next week
            </Button>
          </Flex>
          <Flex gap="2" justify="end">
            <Button size="1" variant="soft" color="gray" onClick={() => { setDraft(""); onChange(null) }}>
              Clear
            </Button>
            <Button size="1" onClick={() => onChange(draft || null)}>
              Apply
            </Button>
          </Flex>
        </Flex>
      </Popover.Content>
    </Popover.Root>
  )
}
