"use client"

import { DropdownMenu, Text } from "@radix-ui/themes"
import type { Project } from "@gothenburg/protocol"

type Props = {
  value: string | null
  projects: Project[]
  onChange: (next: string | null) => void
  disabled?: boolean
  children: React.ReactNode
}

export function IssueProjectPicker({ value, projects, onChange, disabled, children }: Props) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger disabled={disabled}>
        <button type="button" className="issue-picker-trigger" aria-label="Change project">
          {children}
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content>
        <DropdownMenu.Item
          onSelect={(e) => {
            e.preventDefault()
            if (value !== null) onChange(null)
          }}
        >
          <Text color="gray">No project</Text>
          {value === null && <span style={{ marginLeft: "auto", opacity: 0.6 }}>✓</span>}
        </DropdownMenu.Item>
        {projects.length > 0 && <DropdownMenu.Separator />}
        {projects.map((p) => (
          <DropdownMenu.Item
            key={p.id}
            onSelect={(e) => {
              e.preventDefault()
              if (p.id !== value) onChange(p.id)
            }}
          >
            {p.name}
            {p.id === value && <span style={{ marginLeft: "auto", opacity: 0.6 }}>✓</span>}
          </DropdownMenu.Item>
        ))}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  )
}
