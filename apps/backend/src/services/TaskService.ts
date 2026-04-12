import { Effect, Context, Layer } from "effect"
import type { Task, CreateTaskRequest, UpdateTaskRequest } from "@gothenburg/protocol"
import { NotFoundError } from "../lib/helpers.js"

export class TaskService extends Context.Tag("TaskService")<
  TaskService,
  {
    readonly list: Effect.Effect<Task[]>
    readonly getById: (id: string) => Effect.Effect<Task, NotFoundError>
    readonly create: (req: CreateTaskRequest) => Effect.Effect<Task>
    readonly update: (id: string, req: UpdateTaskRequest) => Effect.Effect<Task, NotFoundError>
    readonly remove: (id: string) => Effect.Effect<void, NotFoundError>
    readonly listByMilestone: (milestoneId: string) => Effect.Effect<Task[]>
    readonly listByMilestones: (milestoneIds: string[]) => Effect.Effect<Task[]>
  }
>() {}

export const TaskServiceLive = Layer.succeed(TaskService, (() => {
  const store = new Map<string, Task>()

  return {
    list: Effect.sync(() => Array.from(store.values())),

    getById: (id: string) =>
      Effect.sync(() => store.get(id)).pipe(
        Effect.flatMap((item) =>
          item ? Effect.succeed(item) : Effect.fail(new NotFoundError({ entity: "Task", id }))
        )
      ),

    create: (req: CreateTaskRequest) =>
      Effect.sync(() => {
        const now = new Date()
        const task: Task = {
          id: crypto.randomUUID() as any,
          milestoneId: req.milestoneId,
          title: req.title,
          description: req.description ?? "",
          status: req.status ?? "backlog",
          priority: req.priority ?? "none",
          createdAt: now,
          updatedAt: now,
        }
        store.set(task.id, task)
        return task
      }),

    update: (id: string, req: UpdateTaskRequest) =>
      Effect.gen(function* () {
        const existing = store.get(id)
        if (!existing) return yield* Effect.fail(new NotFoundError({ entity: "Task", id }))
        const updated: Task = {
          ...existing,
          ...(req.title !== undefined && { title: req.title }),
          ...(req.description !== undefined && { description: req.description }),
          ...(req.status !== undefined && { status: req.status }),
          ...(req.priority !== undefined && { priority: req.priority }),
          updatedAt: new Date(),
        }
        store.set(id, updated)
        return updated
      }),

    remove: (id: string) =>
      Effect.gen(function* () {
        if (!store.has(id)) return yield* Effect.fail(new NotFoundError({ entity: "Task", id }))
        store.delete(id)
      }),

    listByMilestone: (milestoneId: string) =>
      Effect.sync(() =>
        Array.from(store.values()).filter((t) => t.milestoneId === milestoneId)
      ),

    listByMilestones: (milestoneIds: string[]) =>
      Effect.sync(() => {
        const idSet = new Set(milestoneIds)
        return Array.from(store.values()).filter((t) => idSet.has(t.milestoneId))
      }),
  }
})())
