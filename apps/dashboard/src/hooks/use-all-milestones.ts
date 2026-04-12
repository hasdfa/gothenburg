import useSWR from "swr"
import type { Milestone } from "@gothenburg/protocol"
import { fetcher } from "@/lib/api"
import { API } from "@gothenburg/protocol"

export function useAllMilestones() {
  const { data, error, isLoading, mutate } = useSWR<Milestone[]>(API.milestones.list.path, fetcher)
  return { milestones: data ?? [], error, isLoading, mutate }
}
