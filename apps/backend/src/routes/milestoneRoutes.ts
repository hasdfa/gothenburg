import { Effect } from "effect"
import { HttpRouter, HttpServerResponse } from "@effect/platform"
import { API, CreateMilestoneRequest, UpdateMilestoneRequest } from "@gothenburg/protocol"
import { MilestoneService } from "../services/MilestoneService.js"
import { parseJsonBody, catchNotFound, catchParseError } from "../lib/helpers.js"

export const milestoneRoutes = <E, R>(router: HttpRouter.HttpRouter<E, R>) =>
  router.pipe(
    HttpRouter.get(
      API.milestones.list.path,
      Effect.gen(function* () {
        const svc = yield* MilestoneService
        const milestones = yield* svc.list
        return HttpServerResponse.unsafeJson(milestones)
      })
    ),

    HttpRouter.post(
      API.milestones.create.path,
      Effect.gen(function* () {
        const svc = yield* MilestoneService
        const body = yield* parseJsonBody(CreateMilestoneRequest)
        const milestone = yield* svc.create(body)
        return HttpServerResponse.unsafeJson(milestone, { status: 201 })
      }).pipe(catchParseError, Effect.orDie)
    ),

    HttpRouter.get(
      API.milestones.get.path,
      Effect.gen(function* () {
        const svc = yield* MilestoneService
        const p = yield* HttpRouter.params
        const milestone = yield* svc.getById(p.id!)
        return HttpServerResponse.unsafeJson(milestone)
      }).pipe(catchNotFound)
    ),

    HttpRouter.patch(
      API.milestones.update.path,
      Effect.gen(function* () {
        const svc = yield* MilestoneService
        const p = yield* HttpRouter.params
        const body = yield* parseJsonBody(UpdateMilestoneRequest)
        const milestone = yield* svc.update(p.id!, body)
        return HttpServerResponse.unsafeJson(milestone)
      }).pipe(catchNotFound, catchParseError, Effect.orDie)
    ),

    HttpRouter.del(
      API.milestones.delete.path,
      Effect.gen(function* () {
        const svc = yield* MilestoneService
        const p = yield* HttpRouter.params
        yield* svc.remove(p.id!)
        return HttpServerResponse.empty({ status: 204 })
      }).pipe(catchNotFound)
    ),

    HttpRouter.get(
      API.milestones.listByProject.path,
      Effect.gen(function* () {
        const svc = yield* MilestoneService
        const p = yield* HttpRouter.params
        const milestones = yield* svc.listByProject(p.projectId!)
        return HttpServerResponse.unsafeJson(milestones)
      })
    ),
  )
