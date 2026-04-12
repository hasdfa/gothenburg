// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// @gothenburg/agent-runtime — Core Types
//
// Unified interface over Claude Agent SDK, Codex SDK, and AI SDK.
// All three backends normalize to: prompt → events → result
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// ────────────────────────────────────────────────────────
// Provider IDs
// ────────────────────────────────────────────────────────

export type ProviderId = "claude-agent" | "codex" | "ai-sdk"

// ────────────────────────────────────────────────────────
// Agent Events — normalized stream across all backends
//
// Aligned with @gothenburg/protocol SessionEventType:
//   status_change, tool_call_start, tool_call_end,
//   stdout, stderr, agent_message, error, token_usage
// ────────────────────────────────────────────────────────

export type AgentEventBase = {
  timestamp: number // Date.now()
  elapsedMs: number
}

export type StatusChangeEvent = AgentEventBase & {
  type: "status_change"
  from: string
  to: string
}

export type TextDeltaEvent = AgentEventBase & {
  type: "text_delta"
  text: string
}

export type AgentMessageEvent = AgentEventBase & {
  type: "agent_message"
  text: string
}

export type ToolCallStartEvent = AgentEventBase & {
  type: "tool_call_start"
  toolCallId: string
  tool: string
  args: unknown
}

export type ToolCallEndEvent = AgentEventBase & {
  type: "tool_call_end"
  toolCallId: string
  tool: string
  result: unknown
  durationMs: number
}

export type TokenUsageEvent = AgentEventBase & {
  type: "token_usage"
  inputTokens: number
  outputTokens: number
}

export type ErrorEvent = AgentEventBase & {
  type: "error"
  message: string
  details?: unknown
}

export type DoneEvent = AgentEventBase & {
  type: "done"
  result: AgentResult
}

export type AgentEvent =
  | StatusChangeEvent
  | TextDeltaEvent
  | AgentMessageEvent
  | ToolCallStartEvent
  | ToolCallEndEvent
  | TokenUsageEvent
  | ErrorEvent
  | DoneEvent

// ────────────────────────────────────────────────────────
// Agent Result — final output from any backend
// ────────────────────────────────────────────────────────

export type AgentResult<T = unknown> = {
  /** Final text output */
  text: string
  /** Parsed structured output if outputSchema was provided */
  structuredOutput?: T
  /** Token usage for the entire run */
  usage: { inputTokens: number; outputTokens: number }
  /** Wall-clock duration of the run */
  durationMs: number
  /** Number of tool-use turns / agent steps */
  steps: number
  /** Backend session/thread ID if applicable */
  sessionId?: string
  /** Raw backend-specific result (escape hatch) */
  raw: unknown
}

// ────────────────────────────────────────────────────────
// JSON Schema (minimal type — no Zod dependency in core)
// ────────────────────────────────────────────────────────

export type JsonSchema = {
  type?: string
  properties?: Record<string, JsonSchema>
  items?: JsonSchema
  required?: string[]
  description?: string
  enum?: unknown[]
  [key: string]: unknown
}

// ────────────────────────────────────────────────────────
// Tool Definition (for AI SDK provider)
// ────────────────────────────────────────────────────────

export type ToolDefinition = {
  description: string
  parameters: JsonSchema
  execute: (args: Record<string, unknown>) => Promise<unknown>
}

// ────────────────────────────────────────────────────────
// Run Options — what the caller passes to run/stream
// ────────────────────────────────────────────────────────

export type AgentRunOptions = {
  /** The task prompt */
  prompt: string

  /** System prompt / instructions */
  systemPrompt?: string

  /** JSON Schema for structured output (all 3 backends support this) */
  outputSchema?: JsonSchema

  /** Abort signal for cancellation */
  abortSignal?: AbortSignal

  /** Timeout in milliseconds */
  timeoutMs?: number

  /** Working directory for file/shell operations */
  cwd?: string

  // ── Backend-specific options (the asymmetry IS the feature) ──

  /** AI SDK: tool definitions with execute functions */
  tools?: Record<string, ToolDefinition>

  /** AI SDK: max agent loop steps */
  maxSteps?: number

  /** Claude Agent SDK: filter built-in tools */
  allowedTools?: string[]

  /** Claude Agent SDK: disallowed tools */
  disallowedTools?: string[]

  /** Claude Agent SDK: permission mode */
  permissionMode?: "default" | "acceptEdits" | "bypassPermissions" | "plan"

  /** Claude Agent SDK / Codex: max budget in USD */
  maxBudgetUsd?: number

  /** Backend-specific escape hatch */
  providerOptions?: Record<string, unknown>

  /** Optional event callback (alternative to streaming) */
  onEvent?: (event: AgentEvent) => void
}

// ────────────────────────────────────────────────────────
// Agent Provider — the interface each backend implements
// ────────────────────────────────────────────────────────

export interface AgentProvider {
  /** Provider identifier */
  readonly id: ProviderId

  /** Run to completion, return final result */
  run(options: AgentRunOptions): Promise<AgentResult>

  /** Stream events as they happen */
  stream(options: AgentRunOptions): AsyncIterable<AgentEvent>
}

// ────────────────────────────────────────────────────────
// Runtime Config — discriminated union per provider
// ────────────────────────────────────────────────────────

export type ClaudeAgentConfig = {
  provider: "claude-agent"
  /** Claude model to use (default: claude-sonnet-4-20250514) */
  model?: string
  /** Tools the agent is allowed to use */
  allowedTools?: string[]
  /** MCP server connections */
  mcpServers?: Record<string, unknown>
  /** Permission mode */
  permissionMode?: "default" | "acceptEdits" | "bypassPermissions" | "plan"
  /** Thinking mode */
  thinking?: "adaptive" | "disabled" | { type: "enabled"; budgetTokens: number }
}

export type CodexConfig = {
  provider: "codex"
  /** Model to use */
  model?: string
  /** Working directory */
  cwd?: string
  /** Sandbox mode */
  sandboxMode?: "read-only" | "workspace-write" | "danger-full-access"
  /** API key (defaults to env) */
  apiKey?: string
}

export type AiSdkConfig = {
  provider: "ai-sdk"
  /**
   * AI SDK LanguageModel instance.
   * e.g. anthropic("claude-sonnet-4-20250514") or openai("gpt-4o")
   * Typed as `unknown` to avoid importing ai-sdk in core types.
   */
  model: unknown
  /** Default tools available for all runs */
  tools?: Record<string, ToolDefinition>
  /** Default max steps for the agent loop */
  maxSteps?: number
}

export type AgentRuntimeConfig = ClaudeAgentConfig | CodexConfig | AiSdkConfig
