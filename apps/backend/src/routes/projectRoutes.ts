import { Effect } from "effect"
import { HttpRouter, HttpServerResponse } from "@effect/platform"
import { API, CreateProjectRequest, UpdateProjectRequest } from "@gothenburg/protocol"
import { ProjectService } from "../services/ProjectService.js"
import { parseJsonBody, catchNotFound, catchParseError } from "../lib/helpers.js"

export const projectRoutes = <E, R>(router: HttpRouter.HttpRouter<E, R>) =>
  router.pipe(
    HttpRouter.get(
      API.projects.list.path,
      Effect.gen(function* () {
        const svc = yield* ProjectService
        const projects = yield* svc.list
        return HttpServerResponse.unsafeJson(projects)
      })
    ),

    HttpRouter.post(
      API.projects.create.path,
      Effect.gen(function* () {
        const svc = yield* ProjectService
        const body = yield* parseJsonBody(CreateProjectRequest)
        const project = yield* svc.create(body)
        return HttpServerResponse.unsafeJson(project, { status: 201 })
      }).pipe(catchParseError, Effect.orDie)
    ),

    HttpRouter.get(
      API.projects.get.path,
      Effect.gen(function* () {
        const svc = yield* ProjectService
        const p = yield* HttpRouter.params
        const project = yield* svc.getById(p.id!)
        return HttpServerResponse.unsafeJson(project)
      }).pipe(catchNotFound)
    ),

    HttpRouter.patch(
      API.projects.update.path,
      Effect.gen(function* () {
        const svc = yield* ProjectService
        const p = yield* HttpRouter.params
        const body = yield* parseJsonBody(UpdateProjectRequest)
        const project = yield* svc.update(p.id!, body)
        return HttpServerResponse.unsafeJson(project)
      }).pipe(catchNotFound, catchParseError, Effect.orDie)
    ),

    HttpRouter.del(
      API.projects.delete.path,
      Effect.gen(function* () {
        const svc = yield* ProjectService
        const p = yield* HttpRouter.params
        yield* svc.remove(p.id!)
        return HttpServerResponse.empty({ status: 204 })
      }).pipe(catchNotFound)
    ),

    HttpRouter.get(
      API.projects.listByTeam.path,
      Effect.gen(function* () {
        const svc = yield* ProjectService
        const p = yield* HttpRouter.params
        const projects = yield* svc.listByTeam(p.teamId!)
        return HttpServerResponse.unsafeJson(projects)
      })
    ),
  )
