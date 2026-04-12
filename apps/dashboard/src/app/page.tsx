"use client"

import { Box, Flex, Heading, Text, Spinner } from "@radix-ui/themes"
import { FolderOpen } from "lucide-react"
import { useTeams } from "@/hooks/use-teams"
import { useAllProjects } from "@/hooks/use-all-projects"
import { useAllTasks } from "@/hooks/use-all-tasks"
import { useAllMilestones } from "@/hooks/use-all-milestones"
import { DashboardSummary } from "@/components/dashboard/DashboardSummary"
import { RecentTasksList } from "@/components/dashboard/RecentTasksList"
import { ProjectCards } from "@/components/dashboard/ProjectCards"
import type { Project, Team, Milestone } from "@gothenburg/protocol"

export default function HomePage() {
  const { teams, isLoading: teamsLoading } = useTeams()
  const { projects, isLoading: projectsLoading } = useAllProjects()
  const { tasks, isLoading: tasksLoading } = useAllTasks()
  const { milestones, isLoading: milestonesLoading } = useAllMilestones()

  const isLoading = teamsLoading || projectsLoading || tasksLoading || milestonesLoading

  if (isLoading) {
    return (
      <Flex align="center" justify="center" style={{ height: "100%" }}>
        <Spinner size="3" />
      </Flex>
    )
  }

  // Build lookup maps
  const projectMap = new Map<string, Project>(projects.map(p => [p.id, p]))
  const teamMap = new Map<string, Team>(teams.map(t => [t.id, t]))
  const milestoneMap = new Map<string, Milestone>(milestones.map(m => [m.id, m]))

  // Build tasksByProject through milestones: task.milestoneId -> milestone.projectId -> project
  const tasksByProject = new Map<string, typeof tasks>()
  for (const task of tasks) {
    const milestone = milestoneMap.get(task.milestoneId)
    const projectId = milestone?.projectId
    if (projectId) {
      const arr = tasksByProject.get(projectId) ?? []
      arr.push(task)
      tasksByProject.set(projectId, arr)
    }
  }

  // Empty state — no data at all
  if (teams.length === 0 && projects.length === 0) {
    return (
      <Flex direction="column" align="center" justify="center" gap="3" style={{ height: "100%" }}>
        <FolderOpen size={48} style={{ color: "var(--gray-8)" }} />
        <Heading size="5">Welcome to Gothenburg</Heading>
        <Text color="gray" size="2">Create your first team and project to get started.</Text>
      </Flex>
    )
  }

  const inProgress = tasks.filter(t => t.status === "in_progress").length
  const projectCount = projects.length

  return (
    <Box px="5" py="5" style={{ maxWidth: 960, margin: "0 auto" }}>
      <Flex direction="column" gap="5">
        {/* Header */}
        <Flex direction="column" gap="1">
          <Heading size="6">Dashboard</Heading>
          <Text size="2" color="gray">
            {tasks.length} tasks across {projectCount} project{projectCount !== 1 ? "s" : ""}
            {inProgress > 0 && ` \u00b7 ${inProgress} in progress`}
          </Text>
        </Flex>

        {/* Summary Stats */}
        <DashboardSummary tasks={tasks} />

        {/* Recent Tasks */}
        <RecentTasksList tasks={tasks} projectMap={projectMap} milestoneMap={milestoneMap} />

        {/* Project Cards */}
        <ProjectCards projects={projects} teamMap={teamMap} tasksByProject={tasksByProject} />
      </Flex>
    </Box>
  )
}
