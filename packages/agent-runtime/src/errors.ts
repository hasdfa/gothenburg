// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// @gothenburg/agent-runtime — Error types
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export class AgentRuntimeError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly details?: unknown,
  ) {
    super(message)
    this.name = "AgentRuntimeError"
  }
}

export class ProviderNotInstalledError extends AgentRuntimeError {
  constructor(providerId: string, packageName: string) {
    super(
      `Provider "${providerId}" requires the "${packageName}" package. ` +
        `Install it with: pnpm add ${packageName}`,
      "PROVIDER_NOT_INSTALLED",
      { providerId, packageName },
    )
    this.name = "ProviderNotInstalledError"
  }
}

export class ProviderError extends AgentRuntimeError {
  constructor(
    providerId: string,
    message: string,
    details?: unknown,
  ) {
    super(`[${providerId}] ${message}`, "PROVIDER_ERROR", details)
    this.name = "ProviderError"
  }
}

export class TimeoutError extends AgentRuntimeError {
  constructor(timeoutMs: number) {
    super(
      `Agent run timed out after ${timeoutMs}ms`,
      "TIMEOUT",
      { timeoutMs },
    )
    this.name = "TimeoutError"
  }
}

export class AbortError extends AgentRuntimeError {
  constructor() {
    super("Agent run was aborted", "ABORTED")
    this.name = "AbortError"
  }
}
