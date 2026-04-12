import { Effect, Context, Layer } from "effect"
import type {
  Session,
  SessionEvent,
  SessionEventType,
  CreateSessionRequest,
  UpdateSessionRequest,
} from "@gothenburg/protocol"
import { NotFoundError } from "../lib/helpers.js"

export class SessionService extends Context.Tag("SessionService")<
  SessionService,
  {
    readonly list: Effect.Effect<Session[]>
    readonly getById: (id: string) => Effect.Effect<Session, NotFoundError>
    readonly create: (req: CreateSessionRequest) => Effect.Effect<Session>
    readonly update: (id: string, req: UpdateSessionRequest) => Effect.Effect<Session, NotFoundError>
    readonly cancel: (id: string) => Effect.Effect<Session, NotFoundError>
    readonly listByTask: (taskId: string) => Effect.Effect<Session[]>
    readonly listByAgent: (agentId: string) => Effect.Effect<Session[]>
    readonly addEvent: (sessionId: string, type: SessionEventType, data: Record<string, unknown>) => Effect.Effect<SessionEvent, NotFoundError>
    readonly getEvents: (sessionId: string) => Effect.Effect<SessionEvent[], NotFoundError>
  }
>() {}

export const SessionServiceLive = Layer.succeed(SessionService, (() => {
  const sessions = new Map<string, Session>()
  const events = new Map<string, SessionEvent[]>()

  return {
    list: Effect.sync(() => Array.from(sessions.values())),

    getById: (id: string) =>
      Effect.sync(() => sessions.get(id)).pipe(
        Effect.flatMap((item) =>
          item ? Effect.succeed(item) : Effect.fail(new NotFoundError({ entity: "Session", id }))
        )
      ),

    create: (req: CreateSessionRequest) =>
      Effect.sync(() => {
        const now = new Date()
        const session: Session = {
          id: crypto.randomUUID() as any,
          assignmentId: req.assignmentId,
          taskId: req.taskId,
          agentId: req.agentId,
          status: "pending",
          inputTokens: 0,
          outputTokens: 0,
          startedAt: null,
          completedAt: null,
          elapsedMs: 0,
          output: "",
          errorMessage: "",
          createdAt: now,
          updatedAt: now,
        }
        sessions.set(session.id, session)
        events.set(session.id, [])
        return session
      }),

    update: (id: string, req: UpdateSessionRequest) =>
      Effect.gen(function* () {
        const existing = sessions.get(id)
        if (!existing) return yield* Effect.fail(new NotFoundError({ entity: "Session", id }))
        const now = new Date()
        const updated: Session = {
          ...existing,
          ...(req.status !== undefined && { status: req.status }),
          ...(req.output !== undefined && { output: req.output }),
          ...(req.errorMessage !== undefined && { errorMessage: req.errorMessage }),
          ...(req.inputTokens !== undefined && { inputTokens: req.inputTokens }),
          ...(req.outputTokens !== undefined && { outputTokens: req.outputTokens }),
          // Set startedAt when transitioning to running
          startedAt: req.status === "running" && existing.startedAt === null
            ? now
            : existing.startedAt,
          // Set completedAt when transitioning to a terminal status
          completedAt:
            (req.status === "completed" || req.status === "failed" || req.status === "cancelled") &&
            existing.completedAt === null
              ? now
              : existing.completedAt,
          updatedAt: now,
        }
        sessions.set(id, updated)
        return updated
      }),

    cancel: (id: string) =>
      Effect.gen(function* () {
        const existing = sessions.get(id)
        if (!existing) return yield* Effect.fail(new NotFoundError({ entity: "Session", id }))
        // No-op if already in a terminal state
        if (existing.status === "completed" || existing.status === "failed" || existing.status === "cancelled") {
          return existing
        }
        const now = new Date()
        const updated: Session = {
          ...existing,
          status: "cancelled",
          completedAt: existing.completedAt ?? now,
          updatedAt: now,
        }
        sessions.set(id, updated)
        return updated
      }),

    listByTask: (taskId: string) =>
      Effect.sync(() =>
        Array.from(sessions.values()).filter((s) => s.taskId === taskId)
      ),

    listByAgent: (agentId: string) =>
      Effect.sync(() =>
        Array.from(sessions.values()).filter((s) => s.agentId === agentId)
      ),

    addEvent: (sessionId: string, type: SessionEventType, data: Record<string, unknown>) =>
      Effect.gen(function* () {
        const session = sessions.get(sessionId)
        if (!session) return yield* Effect.fail(new NotFoundError({ entity: "Session", id: sessionId }))
        const sessionEvents = events.get(sessionId) ?? []
        const elapsedMs = session.startedAt
          ? Date.now() - session.startedAt.getTime()
          : 0
        const event: SessionEvent = {
          id: crypto.randomUUID() as any,
          sessionId: session.id,
          type,
          timestamp: new Date(),
          elapsedMs,
          data,
        }
        sessionEvents.push(event)
        events.set(sessionId, sessionEvents)
        return event
      }),

    getEvents: (sessionId: string) =>
      Effect.gen(function* () {
        const session = sessions.get(sessionId)
        if (!session) return yield* Effect.fail(new NotFoundError({ entity: "Session", id: sessionId }))
        return events.get(sessionId) ?? []
      }),
  }
})())
