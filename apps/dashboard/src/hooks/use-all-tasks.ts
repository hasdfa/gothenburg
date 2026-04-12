import useSWR from "swr"
import type { Task } from "@gothenburg/protocol"
import { fetcher } from "@/lib/api"
import { API } from "@gothenburg/protocol"

export function useAllTasks() {
  const { data, error, isLoading, mutate } = useSWR<Task[]>(API.tasks.list.path, fetcher)
  return { tasks: data ?? [], error, isLoading, mutate }
}
