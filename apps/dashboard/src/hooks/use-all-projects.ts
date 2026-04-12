import useSWR from "swr"
import type { Project } from "@gothenburg/protocol"
import { fetcher } from "@/lib/api"
import { API } from "@gothenburg/protocol"

export function useAllProjects() {
  const { data, error, isLoading, mutate } = useSWR<Project[]>(API.projects.list.path, fetcher)
  return { projects: data ?? [], error, isLoading, mutate }
}
