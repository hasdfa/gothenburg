import { Effect } from "effect"
import { HttpRouter, HttpServerResponse } from "@effect/platform"
import { API, CreateTeamRequest, UpdateTeamRequest } from "@gothenburg/protocol"
import { TeamService } from "../services/TeamService.js"
import { parseJsonBody, catchNotFound, catchParseError } from "../lib/helpers.js"

export const teamRoutes = <E, R>(router: HttpRouter.HttpRouter<E, R>) =>
  router.pipe(
    HttpRouter.get(
      API.teams.list.path,
      Effect.gen(function* () {
        const svc = yield* TeamService
        const teams = yield* svc.list
        return HttpServerResponse.unsafeJson(teams)
      })
    ),

    HttpRouter.post(
      API.teams.create.path,
      Effect.gen(function* () {
        const svc = yield* TeamService
        const body = yield* parseJsonBody(CreateTeamRequest)
        const team = yield* svc.create(body)
        return HttpServerResponse.unsafeJson(team, { status: 201 })
      }).pipe(catchParseError, Effect.orDie)
    ),

    HttpRouter.get(
      API.teams.get.path,
      Effect.gen(function* () {
        const svc = yield* TeamService
        const p = yield* HttpRouter.params
        const team = yield* svc.getById(p.id!)
        return HttpServerResponse.unsafeJson(team)
      }).pipe(catchNotFound)
    ),

    HttpRouter.patch(
      API.teams.update.path,
      Effect.gen(function* () {
        const svc = yield* TeamService
        const p = yield* HttpRouter.params
        const body = yield* parseJsonBody(UpdateTeamRequest)
        const team = yield* svc.update(p.id!, body)
        return HttpServerResponse.unsafeJson(team)
      }).pipe(catchNotFound, catchParseError, Effect.orDie)
    ),

    HttpRouter.del(
      API.teams.delete.path,
      Effect.gen(function* () {
        const svc = yield* TeamService
        const p = yield* HttpRouter.params
        yield* svc.remove(p.id!)
        return HttpServerResponse.empty({ status: 204 })
      }).pipe(catchNotFound)
    ),
  )
