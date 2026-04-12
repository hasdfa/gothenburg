"use client"

import useSWR from "swr"
import { API, type Agent, type AgentAssignment, type CreateAgentRequest, type UpdateAgentRequest } from "@gothenburg/protocol"
import { fetcher, apiPost, apiPatch, apiDelete } from "@/lib/api"

export function useAgents() {
  const { data, error, isLoading, mutate } = useSWR<Agent[]>(API.agents.list.path, fetcher)

  const createAgent = async (req: CreateAgentRequest) => {
    const agent = await apiPost<Agent>(API.agents.create.path, req)
    mutate()
    return agent
  }

  const updateAgent = async (id: string, req: UpdateAgentRequest) => {
    const url = API.agents.update.path.replace(":id", id)
    const agent = await apiPatch<Agent>(url, req)
    mutate()
    return agent
  }

  const deleteAgent = async (id: string) => {
    const url = API.agents.delete.path.replace(":id", id)
    await apiDelete(url)
    mutate()
  }

  return { agents: data ?? [], error, isLoading, mutate, createAgent, updateAgent, deleteAgent }
}

export function useTaskAgents(taskId: string | undefined) {
  const path = taskId ? API.agentAssignments.listByTask.path.replace(":taskId", taskId) : null
  const { data, error, isLoading, mutate } = useSWR<AgentAssignment[]>(path, fetcher)
  return { assignments: data ?? [], error, isLoading, mutate }
}
