"use client"

import type { ReactNode } from "react"
import type { Priority } from "@gothenburg/protocol"
import { StatusBadge } from "../common/StatusBadge"
import { PRIORITIES } from "../common/issueEnums"
import { EnumPicker } from "./EnumPicker"

type Props = {
  value: Priority
  onChange: (next: Priority) => void
  disabled?: boolean
  children: ReactNode
}

export function IssuePriorityPicker({ value, onChange, disabled, children }: Props) {
  return (
    <EnumPicker
      value={value}
      options={PRIORITIES}
      onChange={onChange}
      renderOption={(p) => <StatusBadge status={p} type="priority" />}
      ariaLabel="Change priority"
      disabled={disabled}
    >
      {children}
    </EnumPicker>
  )
}
