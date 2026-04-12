import { Effect, Context, Layer } from "effect"
import type { Team, CreateTeamRequest, UpdateTeamRequest } from "@gothenburg/protocol"
import { NotFoundError } from "../lib/helpers.js"

export class TeamService extends Context.Tag("TeamService")<
  TeamService,
  {
    readonly list: Effect.Effect<Team[]>
    readonly getById: (id: string) => Effect.Effect<Team, NotFoundError>
    readonly create: (req: CreateTeamRequest) => Effect.Effect<Team>
    readonly update: (id: string, req: UpdateTeamRequest) => Effect.Effect<Team, NotFoundError>
    readonly remove: (id: string) => Effect.Effect<void, NotFoundError>
  }
>() {}

export const TeamServiceLive = Layer.succeed(TeamService, (() => {
  const store = new Map<string, Team>()

  return {
    list: Effect.sync(() => Array.from(store.values())),

    getById: (id: string) =>
      Effect.sync(() => store.get(id)).pipe(
        Effect.flatMap((item) =>
          item ? Effect.succeed(item) : Effect.fail(new NotFoundError({ entity: "Team", id }))
        )
      ),

    create: (req: CreateTeamRequest) =>
      Effect.sync(() => {
        const now = new Date()
        const team: Team = {
          id: crypto.randomUUID() as any,
          name: req.name,
          description: req.description ?? "",
          createdAt: now,
          updatedAt: now,
        }
        store.set(team.id, team)
        return team
      }),

    update: (id: string, req: UpdateTeamRequest) =>
      Effect.gen(function* () {
        const existing = store.get(id)
        if (!existing) return yield* Effect.fail(new NotFoundError({ entity: "Team", id }))
        const updated: Team = {
          ...existing,
          ...(req.name !== undefined && { name: req.name }),
          ...(req.description !== undefined && { description: req.description }),
          updatedAt: new Date(),
        }
        store.set(id, updated)
        return updated
      }),

    remove: (id: string) =>
      Effect.gen(function* () {
        if (!store.has(id)) return yield* Effect.fail(new NotFoundError({ entity: "Team", id }))
        store.delete(id)
      }),
  }
})())
