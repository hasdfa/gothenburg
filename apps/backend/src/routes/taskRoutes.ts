import { Effect } from "effect"
import { HttpRouter, HttpServerResponse } from "@effect/platform"
import { API, CreateTaskRequest, UpdateTaskRequest } from "@gothenburg/protocol"
import { TaskService } from "../services/TaskService.js"
import { MilestoneService } from "../services/MilestoneService.js"
import { parseJsonBody, catchNotFound, catchParseError } from "../lib/helpers.js"

export const taskRoutes = <E, R>(router: HttpRouter.HttpRouter<E, R>) =>
  router.pipe(
    HttpRouter.get(
      API.tasks.list.path,
      Effect.gen(function* () {
        const svc = yield* TaskService
        const tasks = yield* svc.list
        return HttpServerResponse.unsafeJson(tasks)
      })
    ),

    HttpRouter.post(
      API.tasks.create.path,
      Effect.gen(function* () {
        const svc = yield* TaskService
        const body = yield* parseJsonBody(CreateTaskRequest)
        const task = yield* svc.create(body)
        return HttpServerResponse.unsafeJson(task, { status: 201 })
      }).pipe(catchParseError, Effect.orDie)
    ),

    HttpRouter.get(
      API.tasks.get.path,
      Effect.gen(function* () {
        const svc = yield* TaskService
        const p = yield* HttpRouter.params
        const task = yield* svc.getById(p.id!)
        return HttpServerResponse.unsafeJson(task)
      }).pipe(catchNotFound)
    ),

    HttpRouter.patch(
      API.tasks.update.path,
      Effect.gen(function* () {
        const svc = yield* TaskService
        const p = yield* HttpRouter.params
        const body = yield* parseJsonBody(UpdateTaskRequest)
        const task = yield* svc.update(p.id!, body)
        return HttpServerResponse.unsafeJson(task)
      }).pipe(catchNotFound, catchParseError, Effect.orDie)
    ),

    HttpRouter.del(
      API.tasks.delete.path,
      Effect.gen(function* () {
        const svc = yield* TaskService
        const p = yield* HttpRouter.params
        yield* svc.remove(p.id!)
        return HttpServerResponse.empty({ status: 204 })
      }).pipe(catchNotFound)
    ),

    HttpRouter.get(
      API.tasks.listByMilestone.path,
      Effect.gen(function* () {
        const svc = yield* TaskService
        const p = yield* HttpRouter.params
        const tasks = yield* svc.listByMilestone(p.milestoneId!)
        return HttpServerResponse.unsafeJson(tasks)
      })
    ),

    HttpRouter.get(
      API.tasks.listByProject.path,
      Effect.gen(function* () {
        const taskSvc = yield* TaskService
        const milestoneSvc = yield* MilestoneService
        const p = yield* HttpRouter.params
        const milestones = yield* milestoneSvc.listByProject(p.projectId!)
        const milestoneIds = milestones.map((m) => m.id)
        const tasks = yield* taskSvc.listByMilestones(milestoneIds)
        return HttpServerResponse.unsafeJson(tasks)
      })
    ),
  )
