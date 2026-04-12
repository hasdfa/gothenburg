// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Claude Agent SDK Provider
//
// Maps @anthropic-ai/claude-agent-sdk → AgentProvider interface.
// The Claude Agent SDK is already agent-level, so this is the
// most direct mapping of the three providers.
//
// SDK message types → AgentEvent:
//   system           → status_change (pending → running)
//   assistant        → agent_message + tool_call_start
//   result           → token_usage + status_change + done
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

import type {
  AgentProvider,
  AgentRunOptions,
  AgentResult,
  AgentEvent,
  ClaudeAgentConfig,
} from "../types.js"
import { ProviderNotInstalledError, ProviderError } from "../errors.js"
import { createEventChannel } from "../util/event-channel.js"
import { createTimer } from "../util/timer.js"

// Lazy-loaded SDK types (avoid hard dependency)
type QueryFn = (opts: {
  prompt: string
  options?: Record<string, unknown>
}) => AsyncIterable<Record<string, unknown>>

let _query: QueryFn | null = null

async function loadSdk(): Promise<QueryFn> {
  if (_query) return _query
  try {
    const mod: unknown = await import("@anthropic-ai/claude-agent-sdk")
    _query = (mod as { query: QueryFn }).query
    return _query
  } catch {
    throw new ProviderNotInstalledError(
      "claude-agent",
      "@anthropic-ai/claude-agent-sdk",
    )
  }
}

function buildSdkOptions(
  config: ClaudeAgentConfig,
  options: AgentRunOptions,
): Record<string, unknown> {
  const sdkOpts: Record<string, unknown> = {}

  // Model
  if (config.model) sdkOpts.model = config.model

  // Tools
  const allowedTools = options.allowedTools ?? config.allowedTools
  if (allowedTools) sdkOpts.allowedTools = allowedTools
  if (options.disallowedTools) sdkOpts.disallowedTools = options.disallowedTools

  // Permissions
  const permissionMode = options.permissionMode ?? config.permissionMode
  if (permissionMode) sdkOpts.permissionMode = permissionMode

  // Thinking
  if (config.thinking) sdkOpts.thinking = config.thinking

  // Structured output
  if (options.outputSchema) {
    sdkOpts.outputFormat = {
      type: "json_schema",
      schema: options.outputSchema,
    }
  }

  // System prompt
  if (options.systemPrompt) sdkOpts.systemPrompt = options.systemPrompt

  // Working directory
  if (options.cwd) sdkOpts.cwd = options.cwd

  // Budget
  if (options.maxBudgetUsd) sdkOpts.maxBudgetUsd = options.maxBudgetUsd

  // MCP servers
  if (config.mcpServers) sdkOpts.mcpServers = config.mcpServers

  // Abort signal
  if (options.abortSignal) sdkOpts.abortSignal = options.abortSignal

  // Escape hatch: merge provider-specific options last
  if (options.providerOptions) {
    Object.assign(sdkOpts, options.providerOptions)
  }

  return sdkOpts
}

/** Extract text from a message content block */
function extractText(block: Record<string, unknown>): string | null {
  if (block.type === "text" && typeof block.text === "string") {
    return block.text
  }
  return null
}

/** Extract tool use from a message content block */
function extractToolUse(
  block: Record<string, unknown>,
): { id: string; name: string; input: unknown } | null {
  if (block.type === "tool_use") {
    return {
      id: (block.id as string) ?? crypto.randomUUID(),
      name: block.name as string,
      input: block.input,
    }
  }
  return null
}

export class ClaudeAgentProvider implements AgentProvider {
  readonly id = "claude-agent" as const

  constructor(private config: ClaudeAgentConfig) {}

  async run(options: AgentRunOptions): Promise<AgentResult> {
    let result: AgentResult | null = null
    for await (const event of this.stream(options)) {
      if (event.type === "done") {
        result = event.result
      }
      options.onEvent?.(event)
    }
    if (!result) {
      throw new ProviderError("claude-agent", "No result received from agent")
    }
    return result
  }

  async *stream(options: AgentRunOptions): AsyncIterable<AgentEvent> {
    const query = await loadSdk()
    const timer = createTimer()
    const sdkOpts = buildSdkOptions(this.config, options)

    let totalInputTokens = 0
    let totalOutputTokens = 0
    let steps = 0
    let sessionId: string | undefined
    let resultText = ""
    let structuredOutput: unknown = undefined
    const toolStartTimes = new Map<string, number>()

    // Emit initial status
    yield {
      type: "status_change",
      from: "pending",
      to: "running",
      timestamp: timer.now(),
      elapsedMs: timer.elapsed(),
    }

    try {
      for await (const message of query({ prompt: options.prompt, options: sdkOpts })) {
        const msgType = message.type as string

        // ── System message: initialization ──
        if (msgType === "system") {
          sessionId = message.sessionId as string | undefined
        }

        // ── Assistant message: text + tool calls ──
        if (msgType === "assistant") {
          const content = message.content as Record<string, unknown>[]
            ?? (message.message as Record<string, unknown>)?.content as Record<string, unknown>[]

          if (Array.isArray(content)) {
            for (const block of content) {
              const text = extractText(block)
              if (text) {
                yield {
                  type: "agent_message",
                  text,
                  timestamp: timer.now(),
                  elapsedMs: timer.elapsed(),
                }
              }

              const toolUse = extractToolUse(block)
              if (toolUse) {
                steps++
                toolStartTimes.set(toolUse.id, Date.now())
                yield {
                  type: "tool_call_start",
                  toolCallId: toolUse.id,
                  tool: toolUse.name,
                  args: toolUse.input,
                  timestamp: timer.now(),
                  elapsedMs: timer.elapsed(),
                }
              }
            }
          }
        }

        // ── Tool result messages ──
        if (msgType === "tool_result" || msgType === "tool") {
          const toolCallId = (message.tool_use_id ?? message.toolCallId ?? "") as string
          const startTime = toolStartTimes.get(toolCallId) ?? Date.now()
          toolStartTimes.delete(toolCallId)

          yield {
            type: "tool_call_end",
            toolCallId,
            tool: (message.tool_name ?? message.toolName ?? "unknown") as string,
            result: message.content ?? message.output,
            durationMs: Date.now() - startTime,
            timestamp: timer.now(),
            elapsedMs: timer.elapsed(),
          }
        }

        // ── Result message: final output ──
        if (msgType === "result") {
          resultText = (message.result as string) ?? ""
          structuredOutput = message.structured_output ?? message.structuredOutput

          // Extract usage from result
          const usage = message.usage as Record<string, number> | undefined
          if (usage) {
            totalInputTokens = usage.input_tokens ?? usage.inputTokens ?? totalInputTokens
            totalOutputTokens = usage.output_tokens ?? usage.outputTokens ?? totalOutputTokens
          }

          // Some SDK versions nest usage inside cost_usd sibling
          const costInfo = message.cost as Record<string, number> | undefined
          if (costInfo) {
            totalInputTokens = costInfo.input_tokens ?? totalInputTokens
            totalOutputTokens = costInfo.output_tokens ?? totalOutputTokens
          }

          yield {
            type: "token_usage",
            inputTokens: totalInputTokens,
            outputTokens: totalOutputTokens,
            timestamp: timer.now(),
            elapsedMs: timer.elapsed(),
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
          structuredOutput,
          usage: { inputTokens: totalInputTokens, outputTokens: totalOutputTokens },
          durationMs: timer.elapsed(),
          steps,
          sessionId,
          raw: { resultText, sessionId },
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
          sessionId,
          raw: err,
        },
        timestamp: timer.now(),
        elapsedMs: timer.elapsed(),
      }
    }
  }
}
