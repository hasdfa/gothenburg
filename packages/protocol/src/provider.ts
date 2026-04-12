import { Schema } from "effect"

// ────────────────────────────────────────────────────────
// Provider — a configured agent runtime backend connection
// ────────────────────────────────────────────────────────

export const ProviderId = Schema.String.pipe(Schema.brand("ProviderId"))
export type ProviderId = typeof ProviderId.Type

export const ProviderType = Schema.Literal("claude-agent", "codex", "ai-sdk")
export type ProviderType = typeof ProviderType.Type

// ── Type-specific config schemas ──

export const ClaudeAgentProviderConfig = Schema.Struct({
  type: Schema.Literal("claude-agent"),
  model: Schema.optional(Schema.String),
  apiKey: Schema.optional(Schema.String),
  allowedTools: Schema.optional(Schema.Array(Schema.String)),
  permissionMode: Schema.optional(
    Schema.Literal("default", "acceptEdits", "bypassPermissions", "plan"),
  ),
  thinking: Schema.optional(Schema.String),
  mcpServers: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.Unknown })),
})
export type ClaudeAgentProviderConfig = typeof ClaudeAgentProviderConfig.Type

export const CodexProviderConfig = Schema.Struct({
  type: Schema.Literal("codex"),
  model: Schema.optional(Schema.String),
  apiKey: Schema.optional(Schema.String),
  sandboxMode: Schema.optional(
    Schema.Literal("read-only", "workspace-write", "danger-full-access"),
  ),
  cwd: Schema.optional(Schema.String),
})
export type CodexProviderConfig = typeof CodexProviderConfig.Type

export const AiSdkProviderConfig = Schema.Struct({
  type: Schema.Literal("ai-sdk"),
  model: Schema.optional(Schema.String),
  provider: Schema.optional(Schema.String),
  apiKey: Schema.optional(Schema.String),
  maxSteps: Schema.optional(Schema.Number),
})
export type AiSdkProviderConfig = typeof AiSdkProviderConfig.Type

export const ProviderConfig = Schema.Union(
  ClaudeAgentProviderConfig,
  CodexProviderConfig,
  AiSdkProviderConfig,
)
export type ProviderConfig = typeof ProviderConfig.Type

// ── Provider entity ──

export const Provider = Schema.Struct({
  id: ProviderId,
  name: Schema.String,
  type: ProviderType,
  isDefault: Schema.Boolean,
  config: ProviderConfig,
  createdAt: Schema.DateFromString,
  updatedAt: Schema.DateFromString,
})
export type Provider = typeof Provider.Type

// ── CRUD requests ──

export const CreateProviderRequest = Schema.Struct({
  name: Schema.String,
  type: ProviderType,
  isDefault: Schema.optional(Schema.Boolean),
  config: ProviderConfig,
})
export type CreateProviderRequest = typeof CreateProviderRequest.Type

export const UpdateProviderRequest = Schema.Struct({
  name: Schema.optional(Schema.String),
  isDefault: Schema.optional(Schema.Boolean),
  config: Schema.optional(ProviderConfig),
})
export type UpdateProviderRequest = typeof UpdateProviderRequest.Type
