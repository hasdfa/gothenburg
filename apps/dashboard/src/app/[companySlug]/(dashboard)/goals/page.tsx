"use client"

import { Flex, Heading, Card, Text, Button, Badge } from "@radix-ui/themes"
import { StatusBadge } from "../../../../components/common/StatusBadge"
import { useGoals } from "../../../../lib/hooks"
import styles from "./page.module.css"

export default function GoalsPage() {
  const { data: goals } = useGoals()
  const list = goals ?? []

  return (
    <div className={styles.page}>
      <Flex justify="between" align="center" mb="4">
        <Heading size="6">Goals</Heading>
        <Button>New Goal</Button>
      </Flex>

      <div className={styles.goalList}>
        {list.length === 0 ? (
          <Text size="2" color="gray">No goals yet</Text>
        ) : (
          list.map((goal) => (
            <Card key={goal.id} className={styles.goalCard}>
              <Flex direction="column" gap="2">
                <Flex gap="2" align="center">
                  <Badge size="1" variant="outline">{goal.scope}</Badge>
                  <StatusBadge status={goal.status} type="issue" />
                </Flex>
                <Text size="3" weight="medium">{goal.title}</Text>
                {goal.description && (
                  <Text size="2" color="gray">{goal.description}</Text>
                )}
              </Flex>
            </Card>
          ))
        )}
      </div>
    </div>
  )
}
