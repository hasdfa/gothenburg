import { Effect, Context, Layer } from "effect"
import type { Milestone, CreateMilestoneRequest, UpdateMilestoneRequest } from "@gothenburg/protocol"
import { NotFoundError } from "../lib/helpers.js"

export class MilestoneService extends Context.Tag("MilestoneService")<
  MilestoneService,
  {
    readonly list: Effect.Effect<Milestone[]>
    readonly getById: (id: string) => Effect.Effect<Milestone, NotFoundError>
    readonly create: (req: CreateMilestoneRequest) => Effect.Effect<Milestone>
    readonly update: (id: string, req: UpdateMilestoneRequest) => Effect.Effect<Milestone, NotFoundError>
    readonly remove: (id: string) => Effect.Effect<void, NotFoundError>
    readonly listByProject: (projectId: string) => Effect.Effect<Milestone[]>
  }
>() {}

export const MilestoneServiceLive = Layer.succeed(MilestoneService, (() => {
  const store = new Map<string, Milestone>()

  return {
    list: Effect.sync(() => Array.from(store.values())),

    getById: (id: string) =>
      Effect.sync(() => store.get(id)).pipe(
        Effect.flatMap((item) =>
          item ? Effect.succeed(item) : Effect.fail(new NotFoundError({ entity: "Milestone", id }))
        )
      ),

    create: (req: CreateMilestoneRequest) =>
      Effect.sync(() => {
        const now = new Date()
        const milestone: Milestone = {
          id: crypto.randomUUID() as any,
          projectId: req.projectId,
          name: req.name,
          description: req.description ?? "",
          status: "active",
          createdAt: now,
          updatedAt: now,
        }
        store.set(milestone.id, milestone)
        return milestone
      }),

    update: (id: string, req: UpdateMilestoneRequest) =>
      Effect.gen(function* () {
        const existing = store.get(id)
        if (!existing) return yield* Effect.fail(new NotFoundError({ entity: "Milestone", id }))
        const updated: Milestone = {
          ...existing,
          ...(req.name !== undefined && { name: req.name }),
          ...(req.description !== undefined && { description: req.description }),
          ...(req.status !== undefined && { status: req.status }),
          updatedAt: new Date(),
        }
        store.set(id, updated)
        return updated
      }),

    remove: (id: string) =>
      Effect.gen(function* () {
        if (!store.has(id)) return yield* Effect.fail(new NotFoundError({ entity: "Milestone", id }))
        store.delete(id)
      }),

    listByProject: (projectId: string) =>
      Effect.sync(() =>
        Array.from(store.values()).filter((m) => m.projectId === projectId)
      ),
  }
})())
