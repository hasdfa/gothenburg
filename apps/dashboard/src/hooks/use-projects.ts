"use client"

import useSWR from "swr"
import { API, type Project, type CreateProjectRequest, type UpdateProjectRequest } from "@gothenburg/protocol"
import { fetcher, apiPost, apiPatch, apiDelete } from "@/lib/api"

export function useProjects(teamId: string | undefined) {
  const path = teamId ? API.projects.listByTeam.path.replace(":teamId", teamId) : null
  const { data, error, isLoading, mutate } = useSWR<Project[]>(path, fetcher)

  const createProject = async (req: CreateProjectRequest) => {
    const project = await apiPost<Project>(API.projects.create.path, req)
    mutate()
    return project
  }

  const updateProject = async (id: string, req: UpdateProjectRequest) => {
    const url = API.projects.update.path.replace(":id", id)
    const project = await apiPatch<Project>(url, req)
    mutate()
    return project
  }

  const deleteProject = async (id: string) => {
    const url = API.projects.delete.path.replace(":id", id)
    await apiDelete(url)
    mutate()
  }

  return { projects: data ?? [], error, isLoading, mutate, createProject, updateProject, deleteProject }
}
