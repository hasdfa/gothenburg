// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// AI SDK Provider
//
// Elevates Vercel AI SDK from model-level to agent-level by
// using generateText/streamText with tools + maxSteps to create
// an agent loop.
//
// Unlike Claude Agent SDK and Codex SDK, the AI SDK requires the
// caller to supply tool definitions — there are no built-in tools.
//
// SDK stream parts → AgentEvent:
//   text-delta    → text_delta
//   tool-call     → tool_call_start
//   tool-result   → tool_call_end
//   step-finish   → token_usage
//   finish        → done
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

import type {
  AgentProvider,
  AgentRunOptions,
  AgentResult,
  AgentEvent,
  AiSdkConfig,
  ToolDefinition,
  JsonSchema,
} from "../types.js"
import { ProviderNotInstalledError, ProviderError } from "../errors.js"
import { createTimer } from "../util/timer.js"

// Lazy-loaded SDK functions
type GenerateTextFn = (opts: Record<string, unknown>) => Promise<Record<string, unknown>>
type StreamTextFn = (opts: Record<string, unknown>) => Record<string, unknown>
type ToolFn = (opts: Record<string, unknown>) => unknown

let _generateText: GenerateTextFn | null = null
let _streamText: StreamTextFn | null = null
let _tool: ToolFn | null = null

async function loadSdk(): Promise<{
  generateText: GenerateTextFn
  streamText: StreamTextFn
  tool: ToolFn
}> {
  if (_generateText && _streamText && _tool) {
    return { generateText: _generateText, streamText: _streamText, tool: _tool }
  }
  try {
    const mod: unknown = await import("ai")
    const m = mod as { generateText: GenerateTextFn; streamText: StreamTextFn; tool: ToolFn }
    _generateText = m.generateText
    _streamText = m.streamText
    _tool = m.tool
    return { generateText: _generateText, streamText: _streamText, tool: _tool }
  } catch {
    throw new ProviderNotInstalledError("ai-sdk", "ai")
  }
}

/** Convert our ToolDefinition map to AI SDK tool format */
function convertTools(
  toolFn: ToolFn,
  tools: Record<string, ToolDefinition> | undefined,
): Record<string, unknown> | undefined {
  if (!tools || Object.keys(tools).length === 0) return undefined

  const converted: Record<string, unknown> = {}
  for (const [name, def] of Object.entries(tools)) {
    converted[name] = toolFn({
      description: def.description,
      parameters: def.parameters, // AI SDK accepts JSON Schema via jsonSchema()
      execute: async (args: Record<string, unknown>) => def.execute(args),
    })
  }
  return converted
}

function buildGenerateOptions(
  config: AiSdkConfig,
  options: AgentRunOptions,
  toolFn: ToolFn,
): Record<string, unknown> {
  const opts: Record<string, unknown> = {
    model: config.model,
    prompt: options.prompt,
    maxSteps: options.maxSteps ?? config.maxSteps ?? 10,
  }

  if (options.systemPrompt) opts.system = options.systemPrompt

  // Merge tools: config defaults + run-specific tools
  const allTools = { ...config.tools, ...options.tools }
  const converted = convertTools(toolFn, allTools)
  if (converted) opts.tools = converted

  // Structured output
  if (options.outputSchema) {
    opts.output = {
      type: "json",
      schema: options.outputSchema,
    }
  }

  // Abort signal
  if (options.abortSignal) opts.abortSignal = options.abortSignal

  // Escape hatch
  if (options.providerOptions) Object.assign(opts, options.providerOptions)

  return opts
}

export class AiSdkProvider implements AgentProvider {
  readonly id = "ai-sdk" as const

  constructor(private config: AiSdkConfig) {}

  async run(options: AgentRunOptions): Promise<AgentResult> {
    const { generateText, tool: toolFn } = await loadSdk()
    const timer = createTimer()
    const genOpts = buildGenerateOptions(this.config, options, toolFn)

    const result = await generateText(genOpts)

    const text = (result.text as string) ?? ""
    const output = result.output as unknown
    const usage = result.usage as { promptTokens?: number; completionTokens?: number } | undefined
    const steps = result.steps as unknown[] | undefined

    return {
      text,
      structuredOutput: output ?? undefined,
      usage: {
        inputTokens: usage?.promptTokens ?? 0,
        outputTokens: usage?.completionTokens ?? 0,
      },
      durationMs: timer.elapsed(),
      steps: Array.isArray(steps) ? steps.length : 1,
      raw: result,
    }
  }

  async *stream(options: AgentRunOptions): AsyncIterable<AgentEvent> {
    const { streamText, tool: toolFn } = await loadSdk()
    const timer = createTimer()
    const genOpts = buildGenerateOptions(this.config, options, toolFn)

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
      const streamResult = streamText(genOpts)
      const fullStream = (streamResult as { fullStream: AsyncIterable<Record<string, unknown>> })
        .fullStream

      if (!fullStream) {
        throw new ProviderError("ai-sdk", "streamText did not return fullStream")
      }

      for await (const part of fullStream) {
        const partType = part.type as string

        // ── Text delta ──
        if (partType === "text-delta") {
          const textDelta = part.textDelta as string
          resultText += textDelta
          yield {
            type: "text_delta",
            text: textDelta,
            timestamp: timer.now(),
            elapsedMs: timer.elapsed(),
          }
        }

        // ── Tool call (complete) ──
        if (partType === "tool-call") {
          steps++
          yield {
            type: "tool_call_start",
            toolCallId: (part.toolCallId as string) ?? crypto.randomUUID(),
            tool: part.toolName as string,
            args: part.args,
            timestamp: timer.now(),
            elapsedMs: timer.elapsed(),
          }
        }

        // ── Tool result ──
        if (partType === "tool-result") {
          yield {
            type: "tool_call_end",
            toolCallId: (part.toolCallId as string) ?? "",
            tool: (part.toolName as string) ?? "unknown",
            result: part.result,
            durationMs: 0, // AI SDK doesn't provide per-tool timing
            timestamp: timer.now(),
            elapsedMs: timer.elapsed(),
          }
        }

        // ── Step finish (usage per step) ──
        if (partType === "step-finish") {
          const usage = part.usage as { promptTokens?: number; completionTokens?: number } | undefined
          if (usage) {
            totalInputTokens += usage.promptTokens ?? 0
            totalOutputTokens += usage.completionTokens ?? 0
          }
          yield {
            type: "token_usage",
            inputTokens: totalInputTokens,
            outputTokens: totalOutputTokens,
            timestamp: timer.now(),
            elapsedMs: timer.elapsed(),
          }
        }

        // ── Finish ──
        if (partType === "finish") {
          const usage = part.usage as { promptTokens?: number; completionTokens?: number } | undefined
          if (usage) {
            totalInputTokens = usage.promptTokens ?? totalInputTokens
            totalOutputTokens = usage.completionTokens ?? totalOutputTokens
          }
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
          raw: streamResult,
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
