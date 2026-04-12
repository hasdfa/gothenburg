import useSWR from "swr"
import { API, type Milestone, type UpdateMilestoneRequest } from "@gothenburg/protocol"
import { fetcher, apiPost, apiPatch, apiDelete } from "@/lib/api"

export function useMilestones(projectId: string | undefined) {
  const path = projectId ? API.milestones.listByProject.path.replace(":projectId", projectId) : null
  const { data, error, isLoading, mutate } = useSWR<Milestone[]>(path, fetcher)

  const createMilestone = async (name: string, description?: string) => {
    if (!projectId) return
    const milestone = await apiPost<Milestone>(API.milestones.create.path, { projectId, name, description })
    mutate()
    return milestone
  }

  const updateMilestone = async (milestoneId: string, updates: UpdateMilestoneRequest) => {
    const url = API.milestones.update.path.replace(":id", milestoneId)
    mutate(
      (current) => current?.map(m => m.id === milestoneId ? { ...m, ...updates, updatedAt: new Date().toISOString() as unknown as Date } : m),
      false
    )
    try {
      const milestone = await apiPatch<Milestone>(url, updates)
      mutate()
      return milestone
    } catch (err) {
      mutate()
      throw err
    }
  }

  const deleteMilestone = async (milestoneId: string) => {
    const url = API.milestones.delete.path.replace(":id", milestoneId)
    await apiDelete(url)
    mutate()
  }

  return { milestones: data ?? [], error, isLoading, createMilestone, updateMilestone, deleteMilestone, mutate }
}
