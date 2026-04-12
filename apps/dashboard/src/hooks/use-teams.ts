"use client"

import useSWR from "swr"
import { API, type Team, type CreateTeamRequest, type UpdateTeamRequest } from "@gothenburg/protocol"
import { fetcher, apiPost, apiPatch, apiDelete } from "@/lib/api"

export function useTeams() {
  const { data, error, isLoading, mutate } = useSWR<Team[]>(API.teams.list.path, fetcher)

  const createTeam = async (req: CreateTeamRequest) => {
    const team = await apiPost<Team>(API.teams.create.path, req)
    mutate()
    return team
  }

  const updateTeam = async (id: string, req: UpdateTeamRequest) => {
    const url = API.teams.update.path.replace(":id", id)
    const team = await apiPatch<Team>(url, req)
    mutate()
    return team
  }

  const deleteTeam = async (id: string) => {
    const url = API.teams.delete.path.replace(":id", id)
    await apiDelete(url)
    mutate()
  }

  return { teams: data ?? [], error, isLoading, mutate, createTeam, updateTeam, deleteTeam }
}
