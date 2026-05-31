"use client"

import type { ReactNode } from "react"
import type { IssueStatus } from "@gothenburg/protocol"
import { StatusBadge } from "../common/StatusBadge"
import { ISSUE_STATUSES } from "../common/issueEnums"
import { EnumPicker } from "./EnumPicker"

type Props = {
  value: IssueStatus
  onChange: (next: IssueStatus) => void
  disabled?: boolean
  children: ReactNode
}

export function IssueStatusPicker({ value, onChange, disabled, children }: Props) {
  return (
    <EnumPicker
      value={value}
      options={ISSUE_STATUSES}
      onChange={onChange}
      renderOption={(s) => <StatusBadge status={s} type="issue" />}
      ariaLabel="Change status"
      disabled={disabled}
    >
      {children}
    </EnumPicker>
  )
}
