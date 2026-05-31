"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { api, type IssueListQuery } from "./api"
import type {
  Agent,
  AgentConfiguration,
  Company,
  DailyRunStats,
  HireProposal,
  HireProposalStatus,
  PlanProposal,
  PlanProposalStatus,
  MergeProposal,
  MergeProposalStatus,
  IssueRelation,
  Issue,
  IssueResolvedRelation,
  Message,
  Run,
  RunEvent,
  Project,
  Goal,
  ActivityEntry,
  McpServerRef,
} from "@gothenburg/protocol"

type AsyncState<T> = {
  data: T | null
  loading: boolean
  error: Error | null
  refresh: () => void
}

function useAsync<T>(loader: () => Promise<T>, deps: unknown[] = []): AsyncState<T> {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [tick, setTick] = useState(0)

  const refresh = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    loader()
      .then((result) => {
        if (!cancelled) {
          setData(result)
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err : new Error(String(err)))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])

  return { data, loading, error, refresh }
}

export const useCompany = () => useAsync<Company>(() => api.company.get())
export const useCompanies = () => useAsync<Company[]>(() => api.companies.list())
export const useAgents = () => useAsync<Agent[]>(() => api.agents.list())
export const useAgent = (id: string) => useAsync<Agent>(() => api.agents.get(id), [id])
export const useAgentConfigurations = () =>
  useAsync<AgentConfiguration[]>(() => api.agentConfigurations.list())

/**
 * Stable string key for a query object so it can act as a useAsync dep
 * without re-fetching on every render. Object identity isn't enough — we
 * need value-based equality.
 */
const issueQueryKey = (query?: IssueListQuery): string => {
  if (!query) return ""
  return JSON.stringify({
    status: query.status ? [...query.status].sort() : undefined,
    priority: query.priority ? [...query.priority].sort() : undefined,
    assigneeId: query.assigneeId,
    projectId: query.projectId,
    parentId: query.parentId,
    label: query.label,
    search: query.search,
    sort: query.sort,
    dir: query.dir,
    archived: query.archived,
    blocked: query.blocked,
    running: query.running,
    due: query.due,
  })
}

export const useIssues = (query?: IssueListQuery) =>
  useAsync<Issue[]>(() => api.issues.list(query), [issueQueryKey(query)])
export const useIssue = (id: string) => useAsync<Issue>(() => api.issues.get(id), [id])
export const useMessages = (issueId: string) =>
  useAsync<Message[]>(() => api.issues.listMessages(issueId), [issueId])
export const useLabels = () => useAsync<string[]>(() => api.issues.labels())
export const useIssueRelations = (issueId: string | null) =>
  useAsync<IssueResolvedRelation[]>(
    () => (issueId ? api.issues.listRelations(issueId) : Promise.resolve([])),
    [issueId ?? ""]
  )
export const useIssueActivity = (issueId: string | null) =>
  useAsync<ActivityEntry[]>(
    () =>
      issueId
        ? api.activity.list({ targetType: "issue", targetId: issueId, limit: 200 })
        : Promise.resolve([]),
    [issueId ?? ""]
  )
export const useProjects = () => useAsync<Project[]>(() => api.projects.list())
export const useGoals = () => useAsync<Goal[]>(() => api.goals.list())
export const useActivity = () => useAsync<ActivityEntry[]>(() => api.activity.list())
export const useMcpServers = (agentId: string) =>
  useAsync<McpServerRef[]>(() => api.mcpServers.list(agentId), [agentId])
export const useRuns = (filter: { agentId?: string; issueId?: string } = {}) =>
  useAsync<Run[]>(() => api.runs.list(filter), [filter.agentId, filter.issueId])
export const useDailyRunStats = (days = 14) =>
  useAsync<DailyRunStats[]>(() => api.runs.daily(days), [days])
export const useAcpRegistry = () => useAsync(() => api.acp.registry())
export const useHireProposals = (status: HireProposalStatus | "all" = "pending") =>
  useAsync<HireProposal[]>(
    () => api.hireProposals.list(status === "all" ? undefined : status),
    [status]
  )

export const usePlanProposals = (status: PlanProposalStatus | "all" = "pending") =>
  useAsync<PlanProposal[]>(
    () => api.planProposals.list(status === "all" ? undefined : status),
    [status]
  )

export const useMergeProposals = (status: MergeProposalStatus | "all" = "pending") =>
  useAsync<MergeProposal[]>(
    () => api.mergeProposals.list(status === "all" ? undefined : status),
    [status]
  )

export const useRelations = () => useAsync<IssueRelation[]>(() => api.relations.list(), [])

export const useOrchestration = (rootId: string | null) =>
  useAsync<import("./api").OrchestrationStatus | null>(
    () => (rootId ? api.orchestrations.get(rootId) : Promise.resolve(null)),
    [rootId]
  )

/**
 * Mutation companion to useAsync. Caller is expected to refresh() affected
 * reads on success. The fn ref is kept current so callers can inline a fresh
 * closure each render without breaking `mutate`'s identity.
 */
export function useMutation<TInput, TResult>(
  fn: (input: TInput) => Promise<TResult>
): {
  mutate: (input: TInput) => Promise<TResult>
  pending: boolean
  error: Error | null
} {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const fnRef = useRef(fn)
  fnRef.current = fn

  const mutate = useCallback(async (input: TInput): Promise<TResult> => {
    setPending(true)
    setError(null)
    try {
      return await fnRef.current(input)
    } catch (err) {
      const e = err instanceof Error ? err : new Error(String(err))
      setError(e)
      throw e
    } finally {
      setPending(false)
    }
  }, [])

  return { mutate, pending, error }
}

/** Subscribe to a run's SSE event stream. Returns the events received in order. */
export function useRunEvents(runId: string | null): RunEvent[] {
  const [events, setEvents] = useState<RunEvent[]>([])
  const sourceRef = useRef<EventSource | null>(null)

  useEffect(() => {
    setEvents([])
    if (!runId) return
    const url = api.runs.eventsUrl(runId)
    const source = new EventSource(url)
    sourceRef.current = source

    const onEvent = (e: MessageEvent) => {
      try {
        const parsed = JSON.parse(e.data) as RunEvent
        setEvents((prev) => [...prev, parsed])
      } catch {
        // ignored
      }
    }

    source.addEventListener("message_started", onEvent)
    source.addEventListener("message_chunk", onEvent)
    source.addEventListener("message_completed", onEvent)
    source.addEventListener("tool_call_started", onEvent)
    source.addEventListener("tool_call_completed", onEvent)
    source.addEventListener("tool_call_failed", onEvent)
    source.addEventListener("run_completed", onEvent)
    source.addEventListener("run_failed", onEvent)

    return () => {
      source.close()
      sourceRef.current = null
    }
  }, [runId])

  return events
}
