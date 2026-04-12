"use client"

import Link from "next/link"
import { Flex, Text, Heading, Card } from "@radix-ui/themes"
import { Milestone as MilestoneIcon } from "lucide-react"
import type { Milestone } from "@gothenburg/protocol"
import { MilestoneStatusBadge } from "./MilestoneStatusBadge"

interface MilestoneWithCounts extends Milestone {
  taskCount: number
  doneCount: number
}

interface Props {
  milestones: MilestoneWithCounts[]
  teamId: string
  projectId: string
}

export function MilestoneListView({ milestones, teamId, projectId }: Props) {
  if (milestones.length === 0) {
    return (
      <Flex direction="column" align="center" justify="center" gap="3" py="9" style={{ flex: 1 }}>
        <MilestoneIcon size={48} style={{ color: "var(--gray-8)" }} />
        <Heading size="4">No milestones yet</Heading>
        <Text color="gray" size="2">Create a milestone to start organizing tasks.</Text>
      </Flex>
    )
  }

  return (
    <Flex direction="column" gap="3" p="5" style={{ flex: 1 }}>
      {milestones.map((milestone) => {
        const progress = milestone.taskCount > 0 ? (milestone.doneCount / milestone.taskCount) * 100 : 0
        return (
          <Link
            key={milestone.id}
            href={`/teams/${teamId}/projects/${projectId}/milestones/${milestone.id}`}
            style={{ textDecoration: "none" }}
          >
            <Card className="project-card" style={{ cursor: "pointer" }}>
              <Flex direction="column" gap="2" p="1">
                <Flex align="center" justify="between">
                  <Flex align="center" gap="2">
                    <Heading size="3">{milestone.name}</Heading>
                    <MilestoneStatusBadge status={milestone.status} />
                  </Flex>
                  <Text size="1" color="gray">{milestone.taskCount} tasks</Text>
                </Flex>
                {milestone.description && (
                  <Text size="1" color="gray" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {milestone.description}
                  </Text>
                )}
                {milestone.taskCount > 0 && (
                  <Flex align="center" gap="2">
                    <Flex style={{ flex: 1, height: 4, borderRadius: 2, overflow: "hidden", background: "var(--gray-a3)" }}>
                      <div style={{ width: `${progress}%`, height: "100%", background: "var(--green-9)", transition: "width 0.3s" }} />
                    </Flex>
                    <Text size="1" color="gray">{Math.round(progress)}%</Text>
                  </Flex>
                )}
              </Flex>
            </Card>
          </Link>
        )
      })}
    </Flex>
  )
}
