// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// @gothenburg/agent-runtime
//
// Unified interface over Claude Agent SDK, Codex SDK, and AI SDK.
// Swap agent backends with a single config change.
//
// Usage:
//   import { createAgentRuntime } from "@gothenburg/agent-runtime"
//
//   const runtime = createAgentRuntime({ provider: "claude-agent" })
//   const result = await runtime.run({ prompt: "Fix the bug" })
//
//   for await (const event of runtime.stream({ prompt: "Refactor" })) {
//     console.log(event.type, event)
//   }
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// Core types
export type {
  ProviderId,
  AgentEvent,
  AgentEventBase,
  StatusChangeEvent,
  TextDeltaEvent,
  AgentMessageEvent,
  ToolCallStartEvent,
  ToolCallEndEvent,
  TokenUsageEvent,
  ErrorEvent,
  DoneEvent,
  AgentResult,
  AgentRunOptions,
  AgentProvider,
  JsonSchema,
  ToolDefinition,
  AgentRuntimeConfig,
  ClaudeAgentConfig,
  CodexConfig,
  AiSdkConfig,
} from "./types.js"

// Errors
export {
  AgentRuntimeError,
  ProviderNotInstalledError,
  ProviderError,
  TimeoutError,
  AbortError,
} from "./errors.js"

// Runtime
export { AgentRuntime } from "./runtime.js"

// Factory (primary API)
export { createAgentRuntime, createProvider } from "./create-runtime.js"

// Providers (for advanced use / direct instantiation)
export { ClaudeAgentProvider } from "./providers/claude-agent.provider.js"
export { CodexProvider } from "./providers/codex.provider.js"
export { AiSdkProvider } from "./providers/ai-sdk.provider.js"

// Utilities
export { createEventChannel } from "./util/event-channel.js"
export type { EventChannel } from "./util/event-channel.js"
