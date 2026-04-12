"use client"

import { useParams } from "next/navigation"
import { Box, Flex, Heading, Text, Card } from "@radix-ui/themes"
import { FolderOpen } from "lucide-react"
import Link from "next/link"
import { useTeams } from "@/hooks/use-teams"
import { useProjects } from "@/hooks/use-projects"

export default function TeamPage() {
  const params = useParams<{ teamId: string }>()
  const { teams } = useTeams()
  const { projects } = useProjects(params.teamId)
  const team = teams?.find(t => t.id === params.teamId)

  if (!team) {
    return (
      <Flex align="center" justify="center" style={{ height: "100%" }}>
        <Text color="gray">Team not found</Text>
      </Flex>
    )
  }

  if (projects.length === 0) {
    return (
      <Flex direction="column" align="center" justify="center" gap="3" style={{ height: "100%" }}>
        <FolderOpen size={48} style={{ color: "var(--gray-8)" }} />
        <Heading size="5">No projects in {team.name}</Heading>
        <Text color="gray" size="2">Create a project to start organizing tasks.</Text>
      </Flex>
    )
  }

  return (
    <Box px="5" py="5">
      <Flex direction="column" gap="4">
        <Flex direction="column" gap="1">
          <Heading size="5">{team.name}</Heading>
          {team.description && <Text size="2" color="gray">{team.description}</Text>}
        </Flex>

        <Heading size="3">Projects</Heading>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 12 }}>
          {projects.map((project) => (
            <Link
              key={project.id}
              href={`/teams/${params.teamId}/projects/${project.id}`}
              style={{ textDecoration: "none" }}
            >
              <Card className="project-card" style={{ cursor: "pointer" }}>
                <Flex direction="column" gap="2" p="1">
                  <Heading size="3">{project.name}</Heading>
                  {project.description && (
                    <Text size="1" color="gray">{project.description}</Text>
                  )}
                  <Text size="1" color="gray">{project.status}</Text>
                </Flex>
              </Card>
            </Link>
          ))}
        </div>
      </Flex>
    </Box>
  )
}
