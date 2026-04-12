import { Effect, Stream } from "effect"
import { HttpRouter, HttpServerResponse, Headers } from "@effect/platform"
import { API, CreateSessionRequest, UpdateSessionRequest } from "@gothenburg/protocol"
import { SessionService } from "../services/SessionService.js"
import { SessionEventBus } from "../services/SessionEventBus.js"
import { AgentExecutor } from "../services/AgentExecutor.js"
import { AgentService } from "../services/AgentService.js"
import { ProviderService } from "../services/ProviderService.js"
import { parseJsonBody, catchNotFound, catchParseError } from "../lib/helpers.js"

export const sessionRoutes = <E, R>(router: HttpRouter.HttpRouter<E, R>) =>
  router.pipe(
    HttpRouter.get(
      API.sessions.list.path,
      Effect.gen(function* () {
        const svc = yield* SessionService
        const sessions = yield* svc.list
        return HttpServerResponse.unsafeJson(sessions)
      })
    ),

    HttpRouter.post(
      API.sessions.create.path,
      Effect.gen(function* () {
        const svc = yield* SessionService
        const executor = yield* AgentExecutor
        const agentSvc = yield* AgentService
        const providerSvc = yield* ProviderService
        const body = yield* parseJsonBody(CreateSessionRequest)
        const session = yield* svc.create(body)

        // Look up the agent and its provider to configure execution
        const agent = yield* agentSvc.getById(body.agentId as string)
        const provider = yield* providerSvc.getById(agent.providerId as string)

        yield* executor.execute(session.id, "Execute the assigned task", {
          provider,
          systemPrompt: agent.systemPrompt || undefined,
          allowedTools: agent.allowedTools.length > 0 ? [...agent.allowedTools] : undefined,
          maxBudgetUsd: agent.maxBudgetUsd || undefined,
          maxSteps: agent.maxSteps || undefined,
          model: agent.model || undefined,
        })

        return HttpServerResponse.unsafeJson(session, { status: 201 })
      }).pipe(catchParseError, catchNotFound, Effect.orDie)
    ),

    HttpRouter.get(
      API.sessions.get.path,
      Effect.gen(function* () {
        const svc = yield* SessionService
        const p = yield* HttpRouter.params
        const session = yield* svc.getById(p.id!)
        return HttpServerResponse.unsafeJson(session)
      }).pipe(catchNotFound)
    ),

    HttpRouter.patch(
      API.sessions.update.path,
      Effect.gen(function* () {
        const svc = yield* SessionService
        const p = yield* HttpRouter.params
        const body = yield* parseJsonBody(UpdateSessionRequest)
        const session = yield* svc.update(p.id!, body)
        return HttpServerResponse.unsafeJson(session)
      }).pipe(catchNotFound, catchParseError, Effect.orDie)
    ),

    HttpRouter.post(
      API.sessions.cancel.path,
      Effect.gen(function* () {
        const svc = yield* SessionService
        const p = yield* HttpRouter.params
        const session = yield* svc.cancel(p.id!)
        return HttpServerResponse.unsafeJson(session)
      }).pipe(catchNotFound)
    ),

    HttpRouter.get(
      API.sessions.events.path,
      Effect.gen(function* () {
        const svc = yield* SessionService
        const p = yield* HttpRouter.params
        const events = yield* svc.getEvents(p.id!)
        return HttpServerResponse.unsafeJson(events)
      }).pipe(catchNotFound)
    ),

    HttpRouter.get(
      API.sessions.eventStream.path,
      Effect.gen(function* () {
        const svc = yield* SessionService
        const bus = yield* SessionEventBus
        const p = yield* HttpRouter.params
        const sessionId = p.id!

        // Verify session exists (throws 404 if not)
        yield* svc.getById(sessionId)

        // Use Stream.unwrapScoped so the PubSub subscription is tied
        // to the stream's lifetime and cleaned up on client disconnect
        const sseStream = Stream.unwrapScoped(
          Effect.gen(function* () {
            const queue = yield* bus.subscribe(sessionId)
            return Stream.fromQueue(queue).pipe(
              Stream.filter((event) => event.sessionId === sessionId),
              Stream.map((event) => {
                const data = JSON.stringify(event)
                return new TextEncoder().encode(`data: ${data}\n\n`)
              }),
            )
          })
        )

        return HttpServerResponse.stream(sseStream, {
          contentType: "text/event-stream",
          headers: Headers.fromInput({
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
          }),
        })
      }).pipe(catchNotFound)
    ),

    HttpRouter.get(
      API.sessions.listByTask.path,
      Effect.gen(function* () {
        const svc = yield* SessionService
        const p = yield* HttpRouter.params
        const sessions = yield* svc.listByTask(p.taskId!)
        return HttpServerResponse.unsafeJson(sessions)
      })
    ),

    HttpRouter.get(
      API.sessions.listByAgent.path,
      Effect.gen(function* () {
        const svc = yield* SessionService
        const p = yield* HttpRouter.params
        const sessions = yield* svc.listByAgent(p.agentId!)
        return HttpServerResponse.unsafeJson(sessions)
      })
    ),
  )
