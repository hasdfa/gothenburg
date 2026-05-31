"use client"

import { Dialog, Flex, Text, Kbd } from "@radix-ui/themes"

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
}

const SHORTCUTS: Array<{ keys: string[]; label: string }> = [
  { keys: ["c"], label: "Create new issue" },
  { keys: ["⌘ K"], label: "Open command menu" },
  { keys: ["⌘ B"], label: "Toggle list / board" },
  { keys: ["/"], label: "Focus search" },
  { keys: ["j"], label: "Next row" },
  { keys: ["k"], label: "Previous row" },
  { keys: ["x"], label: "Toggle selection" },
  { keys: ["Enter"], label: "Open selected row / submit dialog" },
  { keys: ["e"], label: "Edit status (detail page)" },
  { keys: ["1"], label: "Status → Backlog" },
  { keys: ["2"], label: "Status → Todo" },
  { keys: ["3"], label: "Status → In Progress" },
  { keys: ["4"], label: "Status → In Review" },
  { keys: ["5"], label: "Status → Done" },
  { keys: ["⌘ Enter"], label: "Submit dialog" },
  { keys: ["?"], label: "Show this dialog" },
  { keys: ["Esc"], label: "Close dialog / clear selection" },
]

export function KeyboardShortcutsDialog({ open, onOpenChange }: Props) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Content style={{ maxWidth: 460 }}>
        <Dialog.Title>Keyboard shortcuts</Dialog.Title>
        <Dialog.Description size="2" color="gray">
          Speed through the issue tracker without leaving the keyboard.
        </Dialog.Description>
        <Flex direction="column" gap="2" mt="3">
          {SHORTCUTS.map((s) => (
            <Flex key={s.label} justify="between" align="center">
              <Text size="2">{s.label}</Text>
              <Flex gap="1">
                {s.keys.map((k) => (
                  <Kbd key={k}>{k}</Kbd>
                ))}
              </Flex>
            </Flex>
          ))}
        </Flex>
      </Dialog.Content>
    </Dialog.Root>
  )
}
