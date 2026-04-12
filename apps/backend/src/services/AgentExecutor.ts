// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// AgentExecutor — Effect service that bridges @gothenburg/agent-runtime
// into the backend's SessionService + SessionEventBus.
//
// Drives a real agent runtime (Claude Agent SDK, Codex SDK, or AI SDK)
// using per-agent provider config, and maps events into the session
// event stream. Falls back to simulation when no SDK is installed.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

import { Effect, Context, Layer, Duration } from "effect"
import type { SessionEventType, Provider } from "@gothenburg/protocol"
import type {
  AgentRuntimeConfig,
  AgentEvent,
  AgentRunOptions,
} from "@gothenburg/agent-runtime"
import {
  createAgentRuntime,
  AgentRuntime,
  ProviderNotInstalledError,
} from "@gothenburg/agent-runtime"
import { SessionService } from "./SessionService.js"
import { SessionEventBus } from "./SessionEventBus.js"

// ────────────────────────────────────────────────────────
// Provider entity → AgentRuntimeConfig conversion
// ────────────────────────────────────────────────────────

function providerToRuntimeConfig(provider: Provider, overrides?: {
  model?: string
  allowedTools?: readonly string[]
}): AgentRuntimeConfig {
  const config = provider.config

  switch (config.type) {
    case "claude-agent":
      return {
        provider: "claude-agent",
        model: overrides?.model || config.model || "claude-sonnet-4-20250514",
        allowedTools: [...(overrides?.allowedTools ?? config.allowedTools ?? ["Read", "Edit", "Bash", "Glob", "Grep"])],
        permissionMode: config.permissionMode ?? "bypassPermissions",
        thinking: (config.thinking ?? "adaptive") as "adaptive" | "disabled",
        mcpServers: config.mcpServers as Record<string, unknown> | undefined,
      }

    case "codex":
      return {
        provider: "codex",
        model: overrides?.model || config.model,
        cwd: config.cwd,
        sandboxMode: config.sandboxMode ?? "workspace-write",
        apiKey: config.apiKey,
      }

    case "ai-sdk":
      // AI SDK needs a LanguageModel instance — we can't construct one from just strings.
      // For now, this is a placeholder that will throw at runtime.
      // A future version could use a model registry pattern.
      throw new Error(
        "AI SDK provider requires a programmatic model instance. " +
        "Use claude-agent or codex provider, or extend the AgentExecutor.",
      )
  }
}

// ────────────────────────────────────────────────────────
// AgentEvent → SessionEvent mapping
// ────────────────────────────────────────────────────────

function mapEventType(event: AgentEvent): { type: SessionEventType; data: Record<string, unknown> } | null {
  switch (event.type) {
    case "status_change":
      return { type: "status_change", data: { from: event.from, to: event.to } }
    case "text_delta":
      return { type: "stdout", data: { text: event.text } }
    case "agent_message":
      return { type: "agent_message", data: { text: event.text } }
    case "tool_call_start":
      return { type: "tool_call_start", data: { tool: event.tool, toolCallId: event.toolCallId, args: event.args } }
    case "tool_call_end":
      return { type: "tool_call_end", data: { tool: event.tool, toolCallId: event.toolCallId, result: event.result, durationMs: event.durationMs } }
    case "token_usage":
      return { type: "token_usage", data: { inputTokens: event.inputTokens, outputTokens: event.outputTokens } }
    case "error":
      return { type: "error", data: { message: event.message, details: event.details } }
    case "done":
      return null
    default:
      return null
  }
}

// ────────────────────────────────────────────────────────
// Execution options passed from session/route layer
// ────────────────────────────────────────────────────────

export type ExecuteOptions = {
  provider: Provider
  systemPrompt?: string
  allowedTools?: string[]
  maxBudgetUsd?: number
  maxSteps?: number
  model?: string
}

// ────────────────────────────────────────────────────────
// Service definition
// ────────────────────────────────────────────────────────

export class AgentExecutor extends Context.Tag("AgentExecutor")<
  AgentExecutor,
  {
    /** Execute an agent run for a session, using the provider config */
    readonly execute: (
      sessionId: string,
      prompt: string,
      options?: ExecuteOptions,
    ) => Effect.Effect<void>
  }
>() {}

export const AgentExecutorLive = Layer.effect(
  AgentExecutor,
  Effect.gen(function* () {
    const sessionSvc = yield* SessionService
    const bus = yield* SessionEventBus

    // Cache runtimes by provider ID to avoid re-creation overhead
    const runtimeCache = new Map<string, AgentRuntime>()

    function getOrCreateRuntime(provider: Provider, overrides?: { model?: string; allowedTools?: readonly string[] }): AgentRuntime | null {
      const cacheKey = `${provider.id}:${overrides?.model ?? ""}:${overrides?.allowedTools?.join(",") ?? ""}`
      const cached = runtimeCache.get(cacheKey)
      if (cached) return cached

      try {
        const config = providerToRuntimeConfig(provider, overrides)
        const runtime = createAgentRuntime(config)
        runtimeCache.set(cacheKey, runtime)
        return runtime
      } catch (err) {
        if (err instanceof ProviderNotInstalledError) return null
        throw err
      }
    }

    // Helper to emit an event and publish it to the bus
    const emitEvent = (sessionId: string, type: SessionEventType, data: Record<string, unknown>) =>
      Effect.gen(function* () {
        const event = yield* sessionSvc.addEvent(sessionId, type, data)
        yield* bus.publish(event)
      })

    // ── Real agent execution ──
    const collectAgentEvents = (runtime: AgentRuntime, runOptions: AgentRunOptions) =>
      Effect.tryPromise({
        try: async () => {
          const events: AgentEvent[] = []
          for await (const event of runtime.stream(runOptions)) {
            events.push(event)
          }
          return events
        },
        catch: (err) => err as Error,
      })

    const executeReal = (
      sessionId: string,
      prompt: string,
      runtime: AgentRuntime,
      opts?: ExecuteOptions,
    ) =>
      Effect.gen(function* () {
        yield* sessionSvc.update(sessionId, { status: "running" })
        yield* emitEvent(sessionId, "status_change", { from: "pending", to: "running" })

        const runOptions: AgentRunOptions = {
          prompt,
          systemPrompt: opts?.systemPrompt,
          allowedTools: opts?.allowedTools,
          maxBudgetUsd: opts?.maxBudgetUsd,
          maxSteps: opts?.maxSteps,
        }

        const eventsOrError = yield* collectAgentEvents(runtime, runOptions).pipe(Effect.either)

        if (eventsOrError._tag === "Left") {
          const message = eventsOrError.left instanceof Error
            ? eventsOrError.left.message
            : String(eventsOrError.left)
          yield* emitEvent(sessionId, "error", { message })
          yield* sessionSvc.update(sessionId, { status: "failed", errorMessage: message })
          yield* emitEvent(sessionId, "status_change", { from: "running", to: "failed" })
          return
        }

        for (const event of eventsOrError.right) {
          const mapped = mapEventType(event)
          if (mapped) {
            yield* emitEvent(sessionId, mapped.type, mapped.data)
          }
          if (event.type === "token_usage") {
            yield* sessionSvc.update(sessionId, {
              inputTokens: event.inputTokens,
              outputTokens: event.outputTokens,
            })
          }
          if (event.type === "done") {
            yield* sessionSvc.update(sessionId, {
              status: "completed",
              output: event.result.text,
              inputTokens: event.result.usage.inputTokens,
              outputTokens: event.result.usage.outputTokens,
            })
            yield* emitEvent(sessionId, "status_change", { from: "running", to: "completed" })
          }
        }
      })

    // ── Simulation fallback ──
    const TOOLS = ["Bash", "write", "read", "web_search", "file_edit"]

    const executeSimulation = (sessionId: string) =>
      Effect.gen(function* () {
        yield* sessionSvc.update(sessionId, { status: "running" })
        yield* emitEvent(sessionId, "status_change", { from: "pending", to: "running" })

        const numSteps = 8 + Math.floor(Math.random() * 8)
        let inputTokens = 0
        let outputTokens = 0

        for (let i = 0; i < numSteps; i++) {
          const tool = TOOLS[Math.floor(Math.random() * TOOLS.length)]!
          yield* emitEvent(sessionId, "tool_call_start", { tool, args: `step ${i + 1}` })
          yield* Effect.sleep(Duration.millis(500 + Math.random() * 1500))
          yield* emitEvent(sessionId, "tool_call_end", { tool, result: "ok" })

          inputTokens += Math.floor(500 + Math.random() * 2000)
          outputTokens += Math.floor(50 + Math.random() * 200)
          yield* emitEvent(sessionId, "token_usage", { inputTokens, outputTokens })
          yield* sessionSvc.update(sessionId, { inputTokens, outputTokens })
          yield* Effect.sleep(Duration.millis(500 + Math.random() * 2000))
        }

        yield* sessionSvc.update(sessionId, { status: "completed", output: "Simulation complete" })
        yield* emitEvent(sessionId, "status_change", { from: "running", to: "completed" })
      })

    return {
      execute: (sessionId: string, prompt: string, options?: ExecuteOptions) => {
        let runtime: AgentRuntime | null = null
        if (options?.provider) {
          try {
            runtime = getOrCreateRuntime(options.provider, {
              model: options.model,
              allowedTools: options.allowedTools,
            })
          } catch {
            // Fall through to simulation
          }
        }

        const effect = runtime
          ? executeReal(sessionId, prompt, runtime, options)
          : executeSimulation(sessionId)

        return effect.pipe(
          Effect.catchAllCause((cause) =>
            Effect.log(`Agent execution error for session ${sessionId}: ${cause}`),
          ),
          Effect.forkDaemon,
          Effect.asVoid,
        )
      },
    }
  }),
)
