import useSWR from "swr"
import { API, type Task, type UpdateTaskRequest } from "@gothenburg/protocol"
import { fetcher, apiPost, apiPatch } from "@/lib/api"

export function useTasks(milestoneId: string | undefined) {
  const path = milestoneId ? API.tasks.listByMilestone.path.replace(":milestoneId", milestoneId) : null
  const { data, error, isLoading, mutate } = useSWR<Task[]>(path, fetcher)

  const createTask = async (title: string, opts?: { description?: string; status?: string; priority?: string }) => {
    if (!milestoneId) return
    const task = await apiPost<Task>(API.tasks.create.path, { milestoneId, title, ...opts })
    mutate()
    return task
  }

  const updateTask = async (taskId: string, updates: UpdateTaskRequest) => {
    const url = API.tasks.update.path.replace(":id", taskId)
    // Optimistic update - immediately update local data
    mutate(
      (current) => current?.map(t => t.id === taskId ? { ...t, ...updates, updatedAt: new Date().toISOString() as unknown as Date } : t),
      false // don't revalidate yet
    )
    try {
      const task = await apiPatch<Task>(url, updates)
      mutate() // revalidate from server
      return task
    } catch (err) {
      mutate() // revert to server state on error
      throw err
    }
  }

  return { tasks: data ?? [], error, isLoading, createTask, updateTask, mutate }
}
