"use client"

import { useEffect, useState } from "react"
import { Badge, Card, Flex, Heading, Text } from "@radix-ui/themes"
import type { AutonomyMode } from "@gothenburg/protocol"
import { api } from "../../../../lib/api"
import styles from "./page.module.css"

const MODES: { value: AutonomyMode; title: string; touches: string; blurb: string }[] = [
  {
    value: "gated",
    title: "Gated",
    touches: "2 approvals / task",
    blurb: "You approve the plan before work starts and the merge before it closes. Safest — best for high-stakes or unfamiliar work.",
  },
  {
    value: "auto-merge",
    title: "Auto-merge",
    touches: "1 approval / task",
    blurb: "You approve the plan; results auto-merge when all sub-tasks finish. Good when you want a look at the plan but trust the output.",
  },
  {
    value: "autopilot",
    title: "Autopilot",
    touches: "0 approvals / task",
    blurb: "Plans auto-approve and merges auto-complete — runs end-to-end with no human gates. Use for routine, low-risk, trusted loops.",
  },
]

export default function SettingsPage() {
  const [mode, setMode] = useState<AutonomyMode | null>(null)
  const [saving, setSaving] = useState<AutonomyMode | null>(null)

  useEffect(() => {
    api.company.getSettings().then((s) => setMode(s.autonomyMode))
  }, [])

  const choose = async (value: AutonomyMode) => {
    setSaving(value)
    try {
      const res = await api.company.setAutonomyMode(value)
      setMode(res.autonomyMode)
    } finally {
      setSaving(null)
    }
  }

  return (
    <div className={styles.page}>
      <Heading size="6" mb="1">Settings</Heading>
      <Text size="2" color="gray" mb="5" as="div">
        Tune how much the agent team can do on its own. A per-issue label
        (<code>autopilot</code> / <code>auto-merge</code>) always overrides this default.
      </Text>

      <Heading size="3" mb="2">Autonomy — safeguards vs. speed</Heading>
      <Flex direction="column" gap="3">
        {MODES.map((m) => {
          const active = mode === m.value
          return (
            <Card
              key={m.value}
              className={`${styles.modeCard} ${active ? styles.active : ""}`}
              onClick={() => !active && saving === null && choose(m.value)}
            >
              <Flex justify="between" align="center" mb="1">
                <Flex gap="2" align="center">
                  <div className={`${styles.radio} ${active ? styles.radioOn : ""}`} />
                  <Text size="3" weight="medium">{m.title}</Text>
                  {active && <Badge color="green" size="1">current</Badge>}
                  {saving === m.value && <Text size="1" color="gray">saving…</Text>}
                </Flex>
                <Badge variant="soft" color="gray">{m.touches}</Badge>
              </Flex>
              <Text size="2" color="gray">{m.blurb}</Text>
            </Card>
          )
        })}
      </Flex>
    </div>
  )
}
