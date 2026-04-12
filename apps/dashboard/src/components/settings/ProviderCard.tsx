"use client"

import { Card, Flex, Text, Badge, IconButton, DropdownMenu } from "@radix-ui/themes"
import { MoreHorizontal, Star, Trash2, Pencil, Bot, Terminal, Zap } from "lucide-react"
import type { Provider } from "@gothenburg/protocol"
import { PROVIDER_TYPES } from "@/lib/constants"

const TYPE_ICONS: Record<string, React.ReactNode> = {
  "claude-agent": <Bot size={14} />,
  "codex": <Terminal size={14} />,
  "ai-sdk": <Zap size={14} />,
}

interface ProviderCardProps {
  provider: Provider
  onEdit: () => void
  onDelete: () => void
  onSetDefault: () => void
}

export function ProviderCard({ provider, onEdit, onDelete, onSetDefault }: ProviderCardProps) {
  const typeInfo = PROVIDER_TYPES.find((t) => t.value === provider.type)

  return (
    <Card>
      <Flex justify="between" align="center">
        <Flex align="center" gap="3">
          <Flex
            align="center"
            justify="center"
            width="36px"
            height="36px"
            style={{
              borderRadius: "var(--radius-2)",
              background: "var(--gray-a3)",
              color: typeInfo?.color ?? "var(--gray-11)",
            }}
          >
            {TYPE_ICONS[provider.type] ?? <Bot size={14} />}
          </Flex>
          <Flex direction="column" gap="1">
            <Flex align="center" gap="2">
              <Text weight="medium" size="2">{provider.name}</Text>
              {provider.isDefault && (
                <Badge color="iris" size="1" variant="soft">Default</Badge>
              )}
            </Flex>
            <Flex align="center" gap="2">
              <Text size="1" color="gray">{typeInfo?.label ?? provider.type}</Text>
              {provider.config.model && (
                <>
                  <Text size="1" color="gray">&middot;</Text>
                  <Text size="1" color="gray">{provider.config.model}</Text>
                </>
              )}
            </Flex>
          </Flex>
        </Flex>

        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            <IconButton variant="ghost" color="gray" size="1">
              <MoreHorizontal size={16} />
            </IconButton>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content size="1">
            <DropdownMenu.Item onClick={onEdit}>
              <Pencil size={14} /> Edit
            </DropdownMenu.Item>
            {!provider.isDefault && (
              <DropdownMenu.Item onClick={onSetDefault}>
                <Star size={14} /> Set as Default
              </DropdownMenu.Item>
            )}
            <DropdownMenu.Separator />
            <DropdownMenu.Item color="red" onClick={onDelete}>
              <Trash2 size={14} /> Delete
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Root>
      </Flex>
    </Card>
  )
}
