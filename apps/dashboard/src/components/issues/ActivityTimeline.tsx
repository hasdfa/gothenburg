"use client"

import { Flex, Text } from "@radix-ui/themes"
import type { ActivityEntry } from "@gothenburg/protocol"
import { formatRelative } from "../../lib/formatRelative"
import styles from "./ActivityTimeline.module.css"

type Props = {
  entries: ActivityEntry[]
  loading?: boolean
}

export function ActivityTimeline({ entries, loading }: Props) {
  if (loading) {
    return (
      <Text size="2" color="gray">
        Loading activity…
      </Text>
    )
  }
  if (entries.length === 0) {
    return (
      <Text size="2" color="gray">
        No activity yet.
      </Text>
    )
  }
  return (
    <Flex direction="column" gap="2">
      {entries.map((entry) => (
        <div key={entry.id} className={styles.row}>
          <div className={styles.dot} />
          <Flex direction="column" gap="0" style={{ flex: 1, minWidth: 0 }}>
            <Text size="2">
              <Text weight="medium">{entry.actorName}</Text>{" "}
              <Text color="gray">{entry.action}</Text>
            </Text>
            <Text size="1" color="gray" title={new Date(entry.timestamp).toLocaleString()}>
              {formatRelative(entry.timestamp)}
            </Text>
          </Flex>
        </div>
      ))}
    </Flex>
  )
}
