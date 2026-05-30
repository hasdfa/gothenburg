"use client"

import type { ReactNode } from "react"
import { DropdownMenu } from "@radix-ui/themes"

type EnumPickerProps<T extends string> = {
  value: T
  options: ReadonlyArray<T>
  onChange: (next: T) => void
  renderOption: (option: T) => ReactNode
  ariaLabel: string
  disabled?: boolean
  children: ReactNode
}

/**
 * Generic dropdown picker for a closed set of string-literal options. Used by
 * `IssueStatusPicker` and `IssuePriorityPicker`; both pass an option set and a
 * render function for the badge representation.
 */
export function EnumPicker<T extends string>({
  value,
  options,
  onChange,
  renderOption,
  ariaLabel,
  disabled,
  children,
}: EnumPickerProps<T>) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger disabled={disabled}>
        <button type="button" className="issue-picker-trigger" aria-label={ariaLabel}>
          {children}
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content>
        {options.map((option) => (
          <DropdownMenu.Item
            key={option}
            onSelect={(e) => {
              e.preventDefault()
              if (option !== value) onChange(option)
            }}
          >
            {renderOption(option)}
            {option === value && <span style={{ marginLeft: "auto", opacity: 0.6 }}>✓</span>}
          </DropdownMenu.Item>
        ))}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  )
}
