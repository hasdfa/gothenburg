"use client"

import { useState } from "react"
import { useParams } from "next/navigation"
import { Flex, Heading, Button, Text, Spinner } from "@radix-ui/themes"
import { Plus } from "lucide-react"
import { useTeams } from "@/hooks/use-teams"
import { useProjects } from "@/hooks/use-projects"
import { useMilestones } from "@/hooks/use-milestones"
import { MilestoneListView } from "@/components/milestones/MilestoneListView"
import { MilestoneCreateModal } from "@/components/milestones/MilestoneCreateModal"
import { Breadcrumbs } from "@/components/shared/Breadcrumbs"
import { useKeyboardShortcut } from "@/hooks/use-keyboard-shortcut"
import { API } from "@gothenburg/protocol"
import type { Task } from "@gothenburg/protocol"
import useSWR from "swr"
import { fetcher } from "@/lib/api"

export default function ProjectPage() {
  const params = useParams<{ teamId: string; projectId: string }>()
  const { teams } = useTeams()
  const { projects } = useProjects(params.teamId)
  const { milestones, isLoading, error, createMilestone } = useMilestones(params.projectId)
  const team = teams?.find(t => t.id === params.teamId)
  const project = projects?.find(p => p.id === params.projectId)
  const [createModalOpen, setCreateModalOpen] = useState(false)

  // Fetch all tasks for this project to show counts per milestone
  const tasksPath = params.projectId ? API.tasks.listByProject.path.replace(":projectId", params.projectId) : null
  const { data: allTasks } = useSWR<Task[]>(tasksPath, fetcher)
  const tasks = allTasks ?? []

  useKeyboardShortcut("c", (e) => { e.preventDefault(); setCreateModalOpen(true) }, { enabled: !createModalOpen })

  // Enrich milestones with task counts
  const milestonesWithCounts = milestones.map(m => {
    const milestoneTasks = tasks.filter(t => t.milestoneId === m.id)
    return {
      ...m,
      taskCount: milestoneTasks.length,
      doneCount: milestoneTasks.filter(t => t.status === "done").length,
    }
  })

  return (
    <Flex direction="column" style={{ height: "100%" }}>
      {/* Header */}
      <Flex align="center" justify="between" px="5" py="3">
        <Flex direction="column">
          <Breadcrumbs items={[
            { label: team?.name ?? "Team", href: `/teams/${params.teamId}` },
            { label: project?.name ?? "Project" },
          ]} />
          <Heading size="5">Milestones</Heading>
        </Flex>
        <Button size="2" variant="solid" onClick={() => setCreateModalOpen(true)}>
          <Plus size={14} />
          New Milestone
        </Button>
      </Flex>

      {/* Content */}
      {error ? (
        <Flex align="center" justify="center" style={{ flex: 1 }}>
          <Text color="red" size="2">Failed to load milestones. Please try again.</Text>
        </Flex>
      ) : isLoading ? (
        <Flex align="center" justify="center" style={{ flex: 1 }}>
          <Spinner size="3" />
        </Flex>
      ) : (
        <MilestoneListView
          milestones={milestonesWithCounts}
          teamId={params.teamId}
          projectId={params.projectId}
        />
      )}

      <MilestoneCreateModal
        open={createModalOpen}
        onOpenChange={setCreateModalOpen}
        onSubmit={({ name, description }) => createMilestone(name, description)}
      />
    </Flex>
  )
}
