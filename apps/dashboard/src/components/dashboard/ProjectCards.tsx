"use client"

import Link from "next/link"
import { Card, Flex, Text, Heading } from "@radix-ui/themes"
import type { Task, Project, Team } from "@gothenburg/protocol"
import { TASK_STATUSES } from "@/lib/constants"

interface Props {
  projects: Project[]
  teamMap: Map<string, Team>
  tasksByProject: Map<string, Task[]>
}

export function ProjectCards({ projects, teamMap, tasksByProject }: Props) {
  if (projects.length === 0) return null

  return (
    <Flex direction="column" gap="3">
      <Heading size="3">Projects</Heading>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 12 }}>
        {projects.map((project) => {
          const team = teamMap.get(project.teamId)
          const tasks = tasksByProject.get(project.id) ?? []
          const total = tasks.length

          return (
            <Link
              key={project.id}
              href={`/teams/${project.teamId}/projects/${project.id}`}
              style={{ textDecoration: "none" }}
            >
              <Card className="project-card" style={{ cursor: "pointer", height: "100%" }}>
                <Flex direction="column" gap="2" p="1">
                  <Flex direction="column" gap="1">
                    <Heading size="3">{project.name}</Heading>
                    {team && <Text size="1" color="gray">{team.name}</Text>}
                  </Flex>
                  {project.description && (
                    <Text size="1" color="gray" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {project.description}
                    </Text>
                  )}
                  <Flex align="center" gap="2" mt="1">
                    <Text size="1" color="gray">{total} tasks</Text>
                    {total > 0 && (
                      <Flex style={{ flex: 1, height: 4, borderRadius: 2, overflow: "hidden", background: "var(--gray-a3)" }}>
                        {TASK_STATUSES.filter(s => s.value !== "cancelled").map((status) => {
                          const count = tasks.filter(t => t.status === status.value).length
                          if (count === 0) return null
                          const pct = (count / total) * 100
                          return (
                            <div
                              key={status.value}
                              style={{
                                width: `${pct}%`,
                                height: "100%",
                                background: status.color,
                              }}
                            />
                          )
                        })}
                      </Flex>
                    )}
                  </Flex>
                </Flex>
              </Card>
            </Link>
          )
        })}
      </div>
    </Flex>
  )
}
