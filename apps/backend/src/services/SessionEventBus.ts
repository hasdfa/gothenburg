import { Effect, Context, Layer, PubSub, Queue, Scope } from "effect"
import type { SessionEvent } from "@gothenburg/protocol"

export class SessionEventBus extends Context.Tag("SessionEventBus")<
  SessionEventBus,
  {
    readonly publish: (event: SessionEvent) => Effect.Effect<void>
    readonly subscribe: (sessionId: string) => Effect.Effect<Queue.Dequeue<SessionEvent>, never, Scope.Scope>
  }
>() {}

export const SessionEventBusLive = Layer.effect(
  SessionEventBus,
  Effect.gen(function* () {
    const pubsub = yield* PubSub.unbounded<SessionEvent>()
    return {
      publish: (event) => PubSub.publish(pubsub, event).pipe(Effect.asVoid),
      subscribe: (_sessionId) =>
        PubSub.subscribe(pubsub),
    }
  })
)
