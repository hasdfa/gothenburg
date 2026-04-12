"use client"

import { Badge } from "@radix-ui/themes"
import { MILESTONE_STATUSES } from "@/lib/constants"

interface Props {
  status: string
}

export function MilestoneStatusBadge({ status }: Props) {
  const config = MILESTONE_STATUSES.find((s) => s.value === status)
  const colorMap: Record<string, "gray" | "blue" | "green" | "orange"> = {
    planning: "gray",
    active: "blue",
    completed: "green",
    archived: "orange",
  }
  return (
    <Badge size="1" variant="soft" color={colorMap[status] ?? "gray"}>
      {config?.label ?? status}
    </Badge>
  )
}
