"use client"

import { Button, Flex, Select, Text, Badge } from "@radix-ui/themes"
import { Link2Off } from "lucide-react"
import { useMemo, useState } from "react"
import type { Issue, IssueRelationType, IssueResolvedRelation } from "@gothenburg/protocol"
import styles from "./IssueRelationEditor.module.css"

type Props = {
  issue: Issue
  issues: Issue[]
  relations: IssueResolvedRelation[]
  onAdd: (type: IssueRelationType, issueId: string) => void
  onRemove: (relationId: string) => void
}

const TYPE_LABEL: Record<IssueRelationType, string> = {
  blocks: "Blocks",
  blocked_by: "Blocked by",
  related: "Related",
  duplicates: "Duplicates",
}

export function IssueRelationEditor({ issue, issues, relations, onAdd, onRemove }: Props) {
  const [type, setType] = useState<IssueRelationType>("blocks")
  const candidates = useMemo(
    () =>
      issues.filter(
        (candidate) =>
          candidate.id !== issue.id &&
          candidate.archivedAt === null &&
          !relations.some((relation) => relation.issue.id === candidate.id && relation.type === type)
      ),
    [issue.id, issues, relations, type]
  )
  const [targetId, setTargetId] = useState("")
  const selectedTarget = targetId || candidates[0]?.id || ""

  return (
    <div className={styles.wrap}>
      <Flex direction="column" gap="2">
        {relations.length === 0 ? (
          <Text size="2" color="gray">No relations.</Text>
        ) : (
          relations.map((relation) => (
            <div key={relation.id} className={styles.relationRow}>
              <Badge size="1" color={relation.type === "blocked_by" ? "red" : "gray"}>
                {TYPE_LABEL[relation.type]}
              </Badge>
              <Text size="2" className={styles.title}>
                {relation.issue.identifier} · {relation.issue.title}
              </Text>
              <button
                type="button"
                className={styles.iconButton}
                onClick={() => onRemove(relation.id)}
                aria-label="Remove relation"
              >
                <Link2Off size={14} />
              </button>
            </div>
          ))
        )}
      </Flex>

      <Flex gap="2" align="center" wrap="wrap" mt="3">
        <Select.Root value={type} onValueChange={(next) => setType(next as IssueRelationType)}>
          <Select.Trigger />
          <Select.Content>
            {(Object.keys(TYPE_LABEL) as IssueRelationType[]).map((key) => (
              <Select.Item key={key} value={key}>{TYPE_LABEL[key]}</Select.Item>
            ))}
          </Select.Content>
        </Select.Root>
        <Select.Root value={selectedTarget} onValueChange={setTargetId}>
          <Select.Trigger placeholder="Issue" />
          <Select.Content>
            {candidates.map((candidate) => (
              <Select.Item key={candidate.id} value={candidate.id}>
                {candidate.identifier} · {candidate.title}
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Root>
        <Button
          size="1"
          disabled={!selectedTarget}
          onClick={() => {
            onAdd(type, selectedTarget)
            setTargetId("")
          }}
        >
          Add relation
        </Button>
      </Flex>
    </div>
  )
}
