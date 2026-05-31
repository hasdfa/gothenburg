"use client"

import { Card, Flex, Text } from "@radix-ui/themes"
import styles from "./ActivityChart.module.css"

type DataPoint = {
  date: string
  runs: number
}

type ActivityChartProps = {
  title: string
  subtitle: string
  data: DataPoint[]
}

export function ActivityChart({ title, subtitle, data }: ActivityChartProps) {
  const maxValue = Math.max(...data.map((d) => d.runs), 1)

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr)
    return `${date.getMonth() + 1}/${date.getDate()}`
  }

  return (
    <Card className={styles.card}>
      <Flex direction="column" gap="3">
        <Flex justify="between" align="baseline">
          <Text size="2" weight="medium">
            {title}
          </Text>
          <Text size="1" color="gray">
            {subtitle}
          </Text>
        </Flex>
        <div className={styles.chartContainer}>
          <div className={styles.bars}>
            {data.map((point, idx) => (
              <div
                key={idx}
                className={styles.bar}
                style={{
                  height: `${(point.runs / maxValue) * 100}%`,
                }}
                title={`${point.date}: ${point.runs} runs`}
              />
            ))}
          </div>
          <div className={styles.labels}>
            <Text size="1" color="gray">
              {formatDate(data[0]?.date || "")}
            </Text>
            <Text size="1" color="gray">
              {formatDate(data[Math.floor(data.length / 2)]?.date || "")}
            </Text>
            <Text size="1" color="gray">
              {formatDate(data[data.length - 1]?.date || "")}
            </Text>
          </div>
        </div>
      </Flex>
    </Card>
  )
}
