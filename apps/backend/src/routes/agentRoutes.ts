import { Effect } from "effect"
import { HttpRouter, HttpServerResponse } from "@effect/platform"
import {
  API,
  CreateAgentRequest,
  UpdateAgentRequest,
  AssignAgentRequest,
  UpdateAgentAssignmentRequest,
} from "@gothenburg/protocol"
import { AgentService } from "../services/AgentService.js"
import { parseJsonBody, catchNotFound, catchParseError } from "../lib/helpers.js"

export const agentRoutes = <E, R>(router: HttpRouter.HttpRouter<E, R>) =>
  router.pipe(
    HttpRouter.get(
      API.agents.list.path,
      Effect.gen(function* () {
        const svc = yield* AgentService
        const agents = yield* svc.list
        return HttpServerResponse.unsafeJson(agents)
      })
    ),

    HttpRouter.post(
      API.agents.create.path,
      Effect.gen(function* () {
        const svc = yield* AgentService
        const body = yield* parseJsonBody(CreateAgentRequest)
        const agent = yield* svc.create(body)
        return HttpServerResponse.unsafeJson(agent, { status: 201 })
      }).pipe(catchParseError, Effect.orDie)
    ),

    HttpRouter.get(
      API.agents.get.path,
      Effect.gen(function* () {
        const svc = yield* AgentService
        const p = yield* HttpRouter.params
        const agent = yield* svc.getById(p.id!)
        return HttpServerResponse.unsafeJson(agent)
      }).pipe(catchNotFound)
    ),

    HttpRouter.patch(
      API.agents.update.path,
      Effect.gen(function* () {
        const svc = yield* AgentService
        const p = yield* HttpRouter.params
        const body = yield* parseJsonBody(UpdateAgentRequest)
        const agent = yield* svc.update(p.id!, body)
        return HttpServerResponse.unsafeJson(agent)
      }).pipe(catchNotFound, catchParseError, Effect.orDie)
    ),

    HttpRouter.del(
      API.agents.delete.path,
      Effect.gen(function* () {
        const svc = yield* AgentService
        const p = yield* HttpRouter.params
        yield* svc.remove(p.id!)
        return HttpServerResponse.empty({ status: 204 })
      }).pipe(catchNotFound)
    ),

    // Agent Assignments
    HttpRouter.post(
      API.agentAssignments.assign.path,
      Effect.gen(function* () {
        const svc = yield* AgentService
        const body = yield* parseJsonBody(AssignAgentRequest)
        const assignment = yield* svc.assign(body)
        return HttpServerResponse.unsafeJson(assignment, { status: 201 })
      }).pipe(catchParseError, Effect.orDie)
    ),

    HttpRouter.get(
      API.agentAssignments.listByTask.path,
      Effect.gen(function* () {
        const svc = yield* AgentService
        const p = yield* HttpRouter.params
        const assignments = yield* svc.listByTask(p.taskId!)
        return HttpServerResponse.unsafeJson(assignments)
      })
    ),

    HttpRouter.get(
      API.agentAssignments.get.path,
      Effect.gen(function* () {
        const svc = yield* AgentService
        const p = yield* HttpRouter.params
        const assignment = yield* svc.getAssignment(p.id!)
        return HttpServerResponse.unsafeJson(assignment)
      }).pipe(catchNotFound)
    ),

    HttpRouter.patch(
      API.agentAssignments.update.path,
      Effect.gen(function* () {
        const svc = yield* AgentService
        const p = yield* HttpRouter.params
        const body = yield* parseJsonBody(UpdateAgentAssignmentRequest)
        const assignment = yield* svc.updateAssignment(p.id!, body)
        return HttpServerResponse.unsafeJson(assignment)
      }).pipe(catchNotFound, catchParseError, Effect.orDie)
    ),

    HttpRouter.del(
      API.agentAssignments.remove.path,
      Effect.gen(function* () {
        const svc = yield* AgentService
        const p = yield* HttpRouter.params
        yield* svc.removeAssignment(p.id!)
        return HttpServerResponse.empty({ status: 204 })
      }).pipe(catchNotFound)
    ),
  )
