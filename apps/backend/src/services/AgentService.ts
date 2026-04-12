import { Effect, Context, Layer } from "effect"
import type {
  Agent,
  CreateAgentRequest,
  UpdateAgentRequest,
  AgentAssignment,
  AssignAgentRequest,
  UpdateAgentAssignmentRequest,
} from "@gothenburg/protocol"
import { NotFoundError } from "../lib/helpers.js"

export class AgentService extends Context.Tag("AgentService")<
  AgentService,
  {
    // Agent templates
    readonly list: Effect.Effect<Agent[]>
    readonly getById: (id: string) => Effect.Effect<Agent, NotFoundError>
    readonly create: (req: CreateAgentRequest) => Effect.Effect<Agent>
    readonly update: (id: string, req: UpdateAgentRequest) => Effect.Effect<Agent, NotFoundError>
    readonly remove: (id: string) => Effect.Effect<void, NotFoundError>
    // Agent assignments
    readonly assign: (req: AssignAgentRequest) => Effect.Effect<AgentAssignment>
    readonly listByTask: (taskId: string) => Effect.Effect<AgentAssignment[]>
    readonly getAssignment: (id: string) => Effect.Effect<AgentAssignment, NotFoundError>
    readonly updateAssignment: (id: string, req: UpdateAgentAssignmentRequest) => Effect.Effect<AgentAssignment, NotFoundError>
    readonly removeAssignment: (id: string) => Effect.Effect<void, NotFoundError>
  }
>() {}

export const AgentServiceLive = Layer.succeed(AgentService, (() => {
  const agents = new Map<string, Agent>()
  const assignments = new Map<string, AgentAssignment>()

  return {
    // Agent templates
    list: Effect.sync(() => Array.from(agents.values())),

    getById: (id: string) =>
      Effect.sync(() => agents.get(id)).pipe(
        Effect.flatMap((item) =>
          item ? Effect.succeed(item) : Effect.fail(new NotFoundError({ entity: "Agent", id }))
        )
      ),

    create: (req: CreateAgentRequest) =>
      Effect.sync(() => {
        const now = new Date()
        const agent: Agent = {
          id: crypto.randomUUID() as any,
          name: req.name,
          role: req.role,
          providerId: req.providerId,
          model: req.model ?? "",
          systemPrompt: req.systemPrompt ?? "",
          allowedTools: req.allowedTools ?? [],
          maxBudgetUsd: req.maxBudgetUsd ?? 0,
          maxSteps: req.maxSteps ?? 0,
          createdAt: now,
          updatedAt: now,
        }
        agents.set(agent.id, agent)
        return agent
      }),

    update: (id: string, req: UpdateAgentRequest) =>
      Effect.gen(function* () {
        const existing = agents.get(id)
        if (!existing) return yield* Effect.fail(new NotFoundError({ entity: "Agent", id }))
        const updated: Agent = {
          ...existing,
          ...(req.name !== undefined && { name: req.name }),
          ...(req.role !== undefined && { role: req.role }),
          ...(req.providerId !== undefined && { providerId: req.providerId }),
          ...(req.model !== undefined && { model: req.model }),
          ...(req.systemPrompt !== undefined && { systemPrompt: req.systemPrompt }),
          ...(req.allowedTools !== undefined && { allowedTools: req.allowedTools }),
          ...(req.maxBudgetUsd !== undefined && { maxBudgetUsd: req.maxBudgetUsd }),
          ...(req.maxSteps !== undefined && { maxSteps: req.maxSteps }),
          updatedAt: new Date(),
        }
        agents.set(id, updated)
        return updated
      }),

    remove: (id: string) =>
      Effect.gen(function* () {
        if (!agents.has(id)) return yield* Effect.fail(new NotFoundError({ entity: "Agent", id }))
        agents.delete(id)
      }),

    // Agent assignments
    assign: (req: AssignAgentRequest) =>
      Effect.sync(() => {
        const now = new Date()
        const assignment: AgentAssignment = {
          id: crypto.randomUUID() as any,
          taskId: req.taskId,
          agentId: req.agentId,
          status: "idle",
          output: "",
          logs: [],
          assignedAt: now,
          updatedAt: now,
        }
        assignments.set(assignment.id, assignment)
        return assignment
      }),

    listByTask: (taskId: string) =>
      Effect.sync(() =>
        Array.from(assignments.values()).filter((a) => a.taskId === taskId)
      ),

    getAssignment: (id: string) =>
      Effect.sync(() => assignments.get(id)).pipe(
        Effect.flatMap((item) =>
          item ? Effect.succeed(item) : Effect.fail(new NotFoundError({ entity: "AgentAssignment", id }))
        )
      ),

    updateAssignment: (id: string, req: UpdateAgentAssignmentRequest) =>
      Effect.gen(function* () {
        const existing = assignments.get(id)
        if (!existing) return yield* Effect.fail(new NotFoundError({ entity: "AgentAssignment", id }))
        const updated: AgentAssignment = {
          ...existing,
          ...(req.status !== undefined && { status: req.status }),
          ...(req.output !== undefined && { output: req.output }),
          ...(req.logs !== undefined && { logs: req.logs }),
          updatedAt: new Date(),
        }
        assignments.set(id, updated)
        return updated
      }),

    removeAssignment: (id: string) =>
      Effect.gen(function* () {
        if (!assignments.has(id)) return yield* Effect.fail(new NotFoundError({ entity: "AgentAssignment", id }))
        assignments.delete(id)
      }),
  }
})())
