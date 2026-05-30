"use client"

import Link from "next/link"
import { Button, Flex, Text, TextField } from "@radix-ui/themes"
import { useState } from "react"
import type { Issue } from "@gothenburg/protocol"
import { StatusBadge } from "../common/StatusBadge"
import styles from "./SubissueList.module.css"

type Props = {
  parent: Issue
  subissues: Issue[]
  onCreate: (title: string) => void
  onUnlink: (issue: Issue) => void
}

export function SubissueList({ parent, subissues, onCreate, onUnlink }: Props) {
  const [title, setTitle] = useState("")

  const submit = () => {
    const next = title.trim()
    if (!next) return
    onCreate(next)
    setTitle("")
  }

  return (
    <div className={styles.wrap}>
      <Flex direction="column" gap="2">
        {subissues.length === 0 ? (
          <Text size="2" color="gray">No subissues.</Text>
        ) : (
          subissues.map((issue) => (
            <div key={issue.id} className={styles.row}>
              <StatusBadge status={issue.status} type="issue" />
              <Link href={`/issues/${issue.identifier}`} className={styles.link}>
                {issue.identifier} · {issue.title}
              </Link>
              <Button size="1" variant="ghost" color="gray" onClick={() => onUnlink(issue)}>
                Unlink
              </Button>
            </div>
          ))
        )}
      </Flex>
      <Flex gap="2" mt="3">
        <TextField.Root
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              submit()
            }
          }}
          placeholder={`Add child of ${parent.identifier}`}
          className={styles.input}
        />
        <Button size="2" onClick={submit} disabled={!title.trim()}>
          Add
        </Button>
      </Flex>
    </div>
  )
}
