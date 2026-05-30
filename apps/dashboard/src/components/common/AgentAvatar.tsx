"use client"

import type { AgentStatus } from "@gothenburg/protocol"
import styles from "./AgentAvatar.module.css"

type AgentAvatarProps = {
  letter: string
  name: string
  status?: AgentStatus
  size?: "sm" | "md" | "lg" | "xl"
  showStatus?: boolean
}

export function AgentAvatar({
  letter,
  name,
  status,
  size = "md",
  showStatus = true,
}: AgentAvatarProps) {
  const sizeClass = styles[size]
  const statusClass = status ? styles[status] : ""

  return (
    <div className={`${styles.avatar} ${sizeClass}`} title={name}>
      <span className={styles.letter}>{letter}</span>
      {showStatus && status && <span className={`${styles.statusDot} ${statusClass}`} />}
    </div>
  )
}
