// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Factory — create an AgentRuntime from config
//
// Usage:
//   const runtime = createAgentRuntime({ provider: "claude-agent" })
//   const runtime = createAgentRuntime({ provider: "codex", model: "codex-mini" })
//   const runtime = createAgentRuntime({ provider: "ai-sdk", model: openai("gpt-4o") })
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

import type { AgentRuntimeConfig, AgentRunOptions, AgentProvider } from "./types.js"
import { AgentRuntimeError } from "./errors.js"
import { AgentRuntime } from "./runtime.js"
import { ClaudeAgentProvider } from "./providers/claude-agent.provider.js"
import { CodexProvider } from "./providers/codex.provider.js"
import { AiSdkProvider } from "./providers/ai-sdk.provider.js"

/**
 * Create an AgentRuntime from a config object.
 *
 * The provider SDK is lazily imported on first use — only install
 * the SDK for the provider you're actually using.
 */
export function createAgentRuntime(
  config: AgentRuntimeConfig,
  defaults?: Partial<AgentRunOptions>,
): AgentRuntime {
  const provider = createProvider(config)
  return new AgentRuntime(provider, defaults)
}

/**
 * Create a raw AgentProvider (for advanced use cases where
 * you don't want the AgentRuntime wrapper).
 */
export function createProvider(config: AgentRuntimeConfig): AgentProvider {
  switch (config.provider) {
    case "claude-agent":
      return new ClaudeAgentProvider(config)

    case "codex":
      return new CodexProvider(config)

    case "ai-sdk":
      return new AiSdkProvider(config)

    default:
      throw new AgentRuntimeError(
        `Unknown provider: ${(config as { provider: string }).provider}`,
        "UNKNOWN_PROVIDER",
      )
  }
}
