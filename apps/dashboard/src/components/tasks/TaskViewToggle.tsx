"use client"

import { Flex, IconButton } from "@radix-ui/themes"
import { List, LayoutGrid } from "lucide-react"

interface TaskViewToggleProps {
  value: "list" | "board"
  onChange: (value: "list" | "board") => void
}

export function TaskViewToggle({ value, onChange }: TaskViewToggleProps) {
  return (
    <Flex gap="1">
      <IconButton
        size="2"
        variant={value === "list" ? "solid" : "ghost"}
        color={value === "list" ? undefined : "gray"}
        onClick={() => onChange("list")}
        aria-label="List view"
      >
        <List size={16} />
      </IconButton>
      <IconButton
        size="2"
        variant={value === "board" ? "solid" : "ghost"}
        color={value === "board" ? undefined : "gray"}
        onClick={() => onChange("board")}
        aria-label="Board view"
      >
        <LayoutGrid size={16} />
      </IconButton>
    </Flex>
  )
}
