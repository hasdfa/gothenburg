"use client"

import { Popover, Flex, Text, Button } from "@radix-ui/themes"
import styles from "./pickers.module.css"

type Props = {
  value: number | null
  onChange: (next: number | null) => void
  disabled?: boolean
  children: React.ReactNode
}

const ESTIMATES = [1, 2, 3, 5, 8, 13]

export function IssueEstimatePicker({ value, onChange, disabled, children }: Props) {
  return (
    <Popover.Root>
      <Popover.Trigger disabled={disabled}>
        <button type="button" className="issue-picker-trigger" aria-label="Set estimate">
          {children}
        </button>
      </Popover.Trigger>
      <Popover.Content size="1" style={{ width: 220 }}>
        <Flex direction="column" gap="2">
          <Text size="1" color="gray">
            Estimate
          </Text>
          <div className={styles.optionList}>
            <button
              type="button"
              className={`${styles.optionRow} ${value === null ? styles.optionRowActive : ""}`}
              onClick={() => onChange(null)}
            >
              <span className={styles.checkmark}>{value === null ? "✓" : ""}</span>
              <Text size="2">No estimate</Text>
            </button>
            {ESTIMATES.map((estimate) => (
              <button
                key={estimate}
                type="button"
                className={`${styles.optionRow} ${value === estimate ? styles.optionRowActive : ""}`}
                onClick={() => onChange(estimate)}
              >
                <span className={styles.checkmark}>{value === estimate ? "✓" : ""}</span>
                <Text size="2">{estimate} point{estimate === 1 ? "" : "s"}</Text>
              </button>
            ))}
          </div>
          <Button size="1" variant="soft" color="gray" onClick={() => onChange(null)}>
            Clear
          </Button>
        </Flex>
      </Popover.Content>
    </Popover.Root>
  )
}
