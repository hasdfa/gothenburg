import { Effect, Context, Layer, Duration } from "effect"
import type { SessionEventType } from "@gothenburg/protocol"
import { SessionService } from "./SessionService.js"
import { SessionEventBus } from "./SessionEventBus.js"

export class SessionSimulator extends Context.Tag("SessionSimulator")<
  SessionSimulator,
  {
    readonly startSimulation: (sessionId: string) => Effect.Effect<void>
  }
>() {}

export const SessionSimulatorLive = Layer.effect(
  SessionSimulator,
  Effect.gen(function* () {
    const sessionSvc = yield* SessionService
    const bus = yield* SessionEventBus

    const TOOLS = ["Bash", "write", "read", "web_search", "file_edit"]

    return {
      startSimulation: (sessionId: string) =>
        Effect.gen(function* () {
          // 1. Update session to running
          yield* sessionSvc.update(sessionId, { status: "running" })

          // Helper to emit an event and publish it to the bus
          const emitEvent = (type: SessionEventType, data: Record<string, unknown>) =>
            Effect.gen(function* () {
              const event = yield* sessionSvc.addEvent(sessionId, type, data)
              yield* bus.publish(event)
            })

          // 2. Emit status_change event
          yield* emitEvent("status_change", { from: "pending", to: "running" })

          // 3. Simulate 8-15 tool call steps
          const numSteps = 8 + Math.floor(Math.random() * 8)
          let inputTokens = 0
          let outputTokens = 0

          for (let i = 0; i < numSteps; i++) {
            const tool = TOOLS[Math.floor(Math.random() * TOOLS.length)]!

            // Emit tool_call_start
            yield* emitEvent("tool_call_start", { tool, args: `step ${i + 1}` })

            // Wait 500-2000ms for "tool execution"
            yield* Effect.sleep(Duration.millis(500 + Math.random() * 1500))

            // Emit tool_call_end
            yield* emitEvent("tool_call_end", { tool, result: "ok" })

            // Accumulate token usage
            inputTokens += Math.floor(500 + Math.random() * 2000)
            outputTokens += Math.floor(50 + Math.random() * 200)

            // Emit token_usage event
            yield* emitEvent("token_usage", { inputTokens, outputTokens })

            // Update session with token counts
            yield* sessionSvc.update(sessionId, { inputTokens, outputTokens })

            // Wait 500-2000ms between steps
            yield* Effect.sleep(Duration.millis(500 + Math.random() * 2000))
          }

          // 4. Complete the session
          yield* sessionSvc.update(sessionId, { status: "completed", output: "Simulation complete" })
          yield* emitEvent("status_change", { from: "running", to: "completed" })
        }).pipe(
          Effect.catchAllCause((cause) =>
            Effect.log(`Simulation error for session ${sessionId}: ${cause}`)
          ),
          Effect.forkDaemon,
        ),
    }
  })
)
