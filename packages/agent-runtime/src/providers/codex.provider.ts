// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Codex SDK Provider
//
// Maps @openai/codex-sdk → AgentProvider interface.
// The Codex SDK uses threads and turns — each run() starts a
// fresh thread and runs a single turn.
//
// SDK event types → AgentEvent:
//   ItemCompleted (tool)    → tool_call_start + tool_call_end
//   ItemCompleted (message) → agent_message
//   TurnCompleted           → token_usage + done
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

import type {
  AgentProvider,
  AgentRunOptions,
  AgentResult,
  AgentEvent,
  CodexConfig,
} from "../types.js"
import { ProviderNotInstalledError, ProviderError } from "../errors.js"
import { createTimer } from "../util/timer.js"

// Lazy-loaded SDK types
type CodexClass = new (opts: Record<string, unknown>) => {
  startThread(opts?: Record<string, unknown>): {
    run(prompt: string | unknown[], opts?: Record<string, unknown>): Promise<{
      finalResponse: string
      items: Record<string, unknown>[]
      usage: { input_tokens: number; cached_input_tokens: number; output_tokens: number }
    }>
    runStreamed(prompt: string | unknown[], opts?: Record<string, unknown>): Promise<{
      events: AsyncIterable<Record<string, unknown>>
      finalResponse: Promise<string>
    }>
  }
}

let _Codex: CodexClass | null = null

async function loadSdk(): Promise<CodexClass> {
  if (_Codex) return _Codex
  try {
    const mod: unknown = await import("@openai/codex-sdk")
    _Codex = (mod as { Codex: CodexClass }).Codex
    return _Codex
  } catch {
    throw new ProviderNotInstalledError("codex", "@openai/codex-sdk")
  }
}

function buildCodexConfig(config: CodexConfig): Record<string, unknown> {
  const opts: Record<string, unknown> = {}
  if (config.apiKey) opts.apiKey = config.apiKey
  return opts
}

function buildThreadOptions(
  config: CodexConfig,
  options: AgentRunOptions,
): Record<string, unknown> {
  const opts: Record<string, unknown> = {}
  if (config.model) opts.model = config.model
  if (config.sandboxMode) opts.sandboxMode = config.sandboxMode
  if (options.cwd ?? config.cwd) opts.workingDirectory = options.cwd ?? config.cwd
  if (options.providerOptions) Object.assign(opts, options.providerOptions)
  return opts
}

function buildTurnOptions(options: AgentRunOptions): Record<string, unknown> {
  const opts: Record<string, unknown> = {}
  if (options.outputSchema) opts.outputSchema = options.outputSchema
  if (options.abortSignal) opts.signal = options.abortSignal
  return opts
}

/** Try to determine item type and extract info */
function classifyItem(item: Record<string, unknown>): {
  kind: "tool_call" | "message" | "file_change" | "unknown"
  name?: string
  id?: string
  input?: unknown
  output?: unknown
  text?: string
} {
  const type = item.type as string | undefined

  // Tool call items
  if (type === "tool_call" || type === "mcp_tool_call" || type === "command_execution") {
    return {
      kind: "tool_call",
      name: (item.name ?? item.toolName ?? item.command ?? "unknown") as string,
      id: (item.id ?? item.toolCallId ?? crypto.randomUUID()) as string,
      input: item.input ?? item.args ?? item.command,
      output: item.output ?? item.result,
    }
  }

  // File change items
  if (type === "file_change") {
    return {
      kind: "file_change",
      name: "file_edit",
      id: crypto.randomUUID(),
      input: { path: item.path, action: item.action },
      output: item.diff ?? item.content,
    }
  }

  // Message items
  if (type === "message" || type === "agent_message") {
    const content = item.content ?? item.text
    return {
      kind: "message",
      text: typeof content === "string"
        ? content
        : Array.isArray(content)
          ? (content as Record<string, unknown>[])
              .filter((b) => b.type === "text")
              .map((b) => b.text)
              .join("")
          : JSON.stringify(content),
    }
  }

  return { kind: "unknown" }
}

export class CodexProvider implements AgentProvider {
  readonly id = "codex" as const

  constructor(private config: CodexConfig) {}

  async run(options: AgentRunOptions): Promise<AgentResult> {
    const Codex = await loadSdk()
    const timer = createTimer()
    const codex = new Codex(buildCodexConfig(this.config))
    const thread = codex.startThread(buildThreadOptions(this.config, options))

    const turn = await thread.run(options.prompt, buildTurnOptions(options))

    const steps = turn.items.filter((item) => {
      const kind = classifyItem(item).kind
      return kind === "tool_call" || kind === "file_change"
    }).length

    return {
      text: turn.finalResponse,
      structuredOutput: undefined, // Codex returns structured output in finalResponse as JSON
      usage: {
        inputTokens: turn.usage.input_tokens + turn.usage.cached_input_tokens,
        outputTokens: turn.usage.output_tokens,
      },
      durationMs: timer.elapsed(),
      steps,
      raw: turn,
    }
  }

  async *stream(options: AgentRunOptions): AsyncIterable<AgentEvent> {
    const Codex = await loadSdk()
    const timer = createTimer()
    const codex = new Codex(buildCodexConfig(this.config))
    const thread = codex.startThread(buildThreadOptions(this.config, options))
    const turnOpts = buildTurnOptions(options)

    let totalInputTokens = 0
    let totalOutputTokens = 0
    let steps = 0
    let resultText = ""

    // Emit initial status
    yield {
      type: "status_change",
      from: "pending",
      to: "running",
      timestamp: timer.now(),
      elapsedMs: timer.elapsed(),
    }

    try {
      const streamedTurn = await thread.runStreamed(options.prompt, turnOpts)

      for await (const event of streamedTurn.events) {
        const eventType = event.type as string

        // ── Item completed: tool calls, messages, file changes ──
        if (eventType === "item.completed" || eventType === "ItemCompleted") {
          const item = (event.item ?? event) as Record<string, unknown>
          const classified = classifyItem(item)

          if (classified.kind === "tool_call" || classified.kind === "file_change") {
            steps++
            yield {
              type: "tool_call_start",
              toolCallId: classified.id!,
              tool: classified.name!,
              args: classified.input,
              timestamp: timer.now(),
              elapsedMs: timer.elapsed(),
            }
            yield {
              type: "tool_call_end",
              toolCallId: classified.id!,
              tool: classified.name!,
              result: classified.output,
              durationMs: 0, // Codex doesn't provide per-tool timing
              timestamp: timer.now(),
              elapsedMs: timer.elapsed(),
            }
          } else if (classified.kind === "message" && classified.text) {
            yield {
              type: "agent_message",
              text: classified.text,
              timestamp: timer.now(),
              elapsedMs: timer.elapsed(),
            }
          }
        }

        // ── Item updated: partial streaming ──
        if (eventType === "item.updated" || eventType === "ItemUpdated") {
          const item = (event.item ?? event) as Record<string, unknown>
          if (item.type === "message" || item.type === "agent_message") {
            const text = classifyItem(item).text
            if (text) {
              yield {
                type: "text_delta",
                text,
                timestamp: timer.now(),
                elapsedMs: timer.elapsed(),
              }
            }
          }
        }

        // ── Turn completed ──
        if (eventType === "turn.completed" || eventType === "TurnCompleted") {
          const usage = event.usage as Record<string, number> | undefined
          if (usage) {
            totalInputTokens = (usage.input_tokens ?? 0) + (usage.cached_input_tokens ?? 0)
            totalOutputTokens = usage.output_tokens ?? 0
          }
          resultText = (event.finalResponse as string) ?? ""

          yield {
            type: "token_usage",
            inputTokens: totalInputTokens,
            outputTokens: totalOutputTokens,
            timestamp: timer.now(),
            elapsedMs: timer.elapsed(),
          }
        }
      }

      // If we didn't get resultText from the turn event, await the final response
      if (!resultText) {
        try {
          resultText = await streamedTurn.finalResponse
        } catch {
          // finalResponse may not be available in all SDK versions
        }
      }

      // ── Done ──
      yield {
        type: "status_change",
        from: "running",
        to: "completed",
        timestamp: timer.now(),
        elapsedMs: timer.elapsed(),
      }

      yield {
        type: "done",
        result: {
          text: resultText,
          usage: { inputTokens: totalInputTokens, outputTokens: totalOutputTokens },
          durationMs: timer.elapsed(),
          steps,
          raw: { resultText },
        },
        timestamp: timer.now(),
        elapsedMs: timer.elapsed(),
      }
    } catch (err) {
      yield {
        type: "error",
        message: err instanceof Error ? err.message : String(err),
        details: err,
        timestamp: timer.now(),
        elapsedMs: timer.elapsed(),
      }

      yield {
        type: "status_change",
        from: "running",
        to: "failed",
        timestamp: timer.now(),
        elapsedMs: timer.elapsed(),
      }

      yield {
        type: "done",
        result: {
          text: resultText,
          usage: { inputTokens: totalInputTokens, outputTokens: totalOutputTokens },
          durationMs: timer.elapsed(),
          steps,
          raw: err,
        },
        timestamp: timer.now(),
        elapsedMs: timer.elapsed(),
      }
    }
  }
}
