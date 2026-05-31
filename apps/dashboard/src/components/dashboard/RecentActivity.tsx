"use client"

import Link from "next/link"
import { Card, Flex, Text } from "@radix-ui/themes"
import type { ActivityEntry } from "@gothenburg/protocol"
import { formatRelative } from "../../lib/formatRelative"
import styles from "./RecentActivity.module.css"

type ActivityItemProps = {
  entry: ActivityEntry
}

function ActivityItem({ entry }: ActivityItemProps) {
  const href = entry.targetType === "issue" && entry.targetId
    ? `/issues/${entry.targetName}`
    : entry.targetType === "agent" && entry.targetId
    ? `/agents/${entry.targetId}`
    : undefined

  const content = (
    <Flex gap="2" align="start" className={styles.activityItem}>
      <div className={styles.actorAvatar}>
        {entry.actorName.slice(0, 2).toUpperCase()}
      </div>
      <Flex direction="column" gap="0" className={styles.activityContent}>
        <Text size="2">
          <Text weight="medium">{entry.actorName}</Text>{" "}
          <Text color="gray">{entry.action}</Text>
          {entry.targetName && (
            <>
              {" "}
              <Text>{entry.targetName}</Text>
            </>
          )}
        </Text>
        <Text size="1" color="gray">
          {formatRelative(entry.timestamp)}
        </Text>
      </Flex>
    </Flex>
  )

  if (href) {
    return (
      <Link href={href} className={styles.activityLink}>
        {content}
      </Link>
    )
  }

  return content
}

type RecentActivityProps = {
  entries: ActivityEntry[]
}

export function RecentActivity({ entries }: RecentActivityProps) {
  return (
    <Card className={styles.card}>
      <Flex direction="column" gap="3">
        <Text size="3" weight="medium">
          Recent Activity
        </Text>
        <div className={styles.activityList}>
          {entries.map((entry) => (
            <ActivityItem key={entry.id} entry={entry} />
          ))}
        </div>
      </Flex>
    </Card>
  )
}
