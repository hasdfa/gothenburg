import useSWR from "swr"
import { API, type Session } from "@gothenburg/protocol"
import { fetcher } from "@/lib/api"

export function useSessions() {
  const { data, error, isLoading, mutate } = useSWR<Session[]>(API.sessions.list.path, fetcher)
  return { sessions: data ?? [], error, isLoading, mutate }
}

export function useSession(sessionId: string | undefined) {
  const path = sessionId ? API.sessions.get.path.replace(":id", sessionId) : null
  const { data, error, isLoading, mutate } = useSWR<Session>(path, fetcher)
  return { session: data ?? null, error, isLoading, mutate }
}

export function useTaskSessions(taskId: string | undefined) {
  const path = taskId ? API.sessions.listByTask.path.replace(":taskId", taskId) : null
  const { data, error, isLoading, mutate } = useSWR<Session[]>(path, fetcher)
  return { sessions: data ?? [], error, isLoading, mutate }
}

export function useAgentSessions(agentId: string | undefined) {
  const path = agentId ? API.sessions.listByAgent.path.replace(":agentId", agentId) : null
  const { data, error, isLoading, mutate } = useSWR<Session[]>(path, fetcher)
  return { sessions: data ?? [], error, isLoading, mutate }
}
