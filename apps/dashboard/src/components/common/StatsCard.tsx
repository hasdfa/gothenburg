"use client"

import Link from "next/link"
import { Card, Flex, Text } from "@radix-ui/themes"
import styles from "./StatsCard.module.css"

type StatsCardProps = {
  value: string | number
  label: string
  description: string
  href?: string
}

export function StatsCard({ value, label, description, href }: StatsCardProps) {
  const content = (
    <Card className={styles.card}>
      <Flex direction="column" gap="1">
        <Text size="6" weight="bold" className={styles.value}>
          {value}
        </Text>
        <Text size="2" weight="medium" color="gray">
          {label}
        </Text>
        <Text size="1" color="gray">
          {description}
        </Text>
      </Flex>
    </Card>
  )

  if (href) {
    return (
      <Link href={href} className={styles.link}>
        {content}
      </Link>
    )
  }

  return content
}
