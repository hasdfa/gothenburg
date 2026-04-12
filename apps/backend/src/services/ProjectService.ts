import { Effect, Context, Layer } from "effect"
import type { Project, CreateProjectRequest, UpdateProjectRequest } from "@gothenburg/protocol"
import { NotFoundError } from "../lib/helpers.js"

export class ProjectService extends Context.Tag("ProjectService")<
  ProjectService,
  {
    readonly list: Effect.Effect<Project[]>
    readonly getById: (id: string) => Effect.Effect<Project, NotFoundError>
    readonly create: (req: CreateProjectRequest) => Effect.Effect<Project>
    readonly update: (id: string, req: UpdateProjectRequest) => Effect.Effect<Project, NotFoundError>
    readonly remove: (id: string) => Effect.Effect<void, NotFoundError>
    readonly listByTeam: (teamId: string) => Effect.Effect<Project[]>
  }
>() {}

export const ProjectServiceLive = Layer.succeed(ProjectService, (() => {
  const store = new Map<string, Project>()

  return {
    list: Effect.sync(() => Array.from(store.values())),

    getById: (id: string) =>
      Effect.sync(() => store.get(id)).pipe(
        Effect.flatMap((item) =>
          item ? Effect.succeed(item) : Effect.fail(new NotFoundError({ entity: "Project", id }))
        )
      ),

    create: (req: CreateProjectRequest) =>
      Effect.sync(() => {
        const now = new Date()
        const project: Project = {
          id: crypto.randomUUID() as any,
          teamId: req.teamId,
          name: req.name,
          description: req.description ?? "",
          status: "active",
          createdAt: now,
          updatedAt: now,
        }
        store.set(project.id, project)
        return project
      }),

    update: (id: string, req: UpdateProjectRequest) =>
      Effect.gen(function* () {
        const existing = store.get(id)
        if (!existing) return yield* Effect.fail(new NotFoundError({ entity: "Project", id }))
        const updated: Project = {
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
        if (!store.has(id)) return yield* Effect.fail(new NotFoundError({ entity: "Project", id }))
        store.delete(id)
      }),

    listByTeam: (teamId: string) =>
      Effect.sync(() =>
        Array.from(store.values()).filter((p) => p.teamId === teamId)
      ),
  }
})())
