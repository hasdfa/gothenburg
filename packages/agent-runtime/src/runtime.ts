// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// AgentRuntime — thin orchestration wrapper over a provider
//
// Adds: timeout handling, abort signal propagation, onEvent
// callback bridging, and a friendly API surface.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

import type {
  AgentProvider,
  AgentRunOptions,
  AgentResult,
  AgentEvent,
  ProviderId,
} from "./types.js"
import { TimeoutError, AbortError } from "./errors.js"

export class AgentRuntime {
  constructor(
    private provider: AgentProvider,
    private defaults?: Partial<AgentRunOptions>,
  ) {}

  /** Which provider this runtime is using */
  get providerId(): ProviderId {
    return this.provider.id
  }

  /** Run to completion. Resolves with the final result. */
  async run(options: AgentRunOptions): Promise<AgentResult> {
    const merged = this.mergeDefaults(options)
    const { signal, cleanup } = this.buildAbortSignal(merged)

    try {
      const opts = { ...merged, abortSignal: signal }

      // If onEvent is set, use streaming internally and bridge to callbacks
      if (opts.onEvent) {
        let result: AgentResult | undefined
        for await (const event of this.provider.stream(opts)) {
          opts.onEvent(event)
          if (event.type === "done") result = event.result
        }
        if (!result) {
          throw new Error("Agent run completed without a result event")
        }
        return result
      }

      return await this.provider.run(opts)
    } finally {
      cleanup()
    }
  }

  /** Stream events. The last event is always { type: "done" }. */
  async *stream(options: AgentRunOptions): AsyncIterable<AgentEvent> {
    const merged = this.mergeDefaults(options)
    const { signal, cleanup } = this.buildAbortSignal(merged)

    try {
      const opts = { ...merged, abortSignal: signal }
      for await (const event of this.provider.stream(opts)) {
        options.onEvent?.(event)
        yield event
      }
    } finally {
      cleanup()
    }
  }

  /** Collect all events into an array (useful for testing) */
  async collect(options: AgentRunOptions): Promise<{
    events: AgentEvent[]
    result: AgentResult
  }> {
    const events: AgentEvent[] = []
    let result: AgentResult | undefined

    for await (const event of this.stream(options)) {
      events.push(event)
      if (event.type === "done") result = event.result
    }

    if (!result) {
      throw new Error("Agent run completed without a result event")
    }

    return { events, result }
  }

  // ── Internal helpers ──

  private mergeDefaults(options: AgentRunOptions): AgentRunOptions {
    if (!this.defaults) return options
    return {
      ...this.defaults,
      ...options,
      // Deep merge tools if both have them
      tools: options.tools ?? this.defaults.tools
        ? { ...this.defaults.tools, ...options.tools }
        : undefined,
      // Deep merge providerOptions
      providerOptions: options.providerOptions ?? this.defaults.providerOptions
        ? { ...this.defaults.providerOptions, ...options.providerOptions }
        : undefined,
    }
  }

  private buildAbortSignal(options: AgentRunOptions): {
    signal: AbortSignal
    cleanup: () => void
  } {
    const controller = new AbortController()
    const cleanups: (() => void)[] = []

    // Link to caller's abort signal
    if (options.abortSignal) {
      if (options.abortSignal.aborted) {
        controller.abort(new AbortError())
      } else {
        const onAbort = () => controller.abort(new AbortError())
        options.abortSignal.addEventListener("abort", onAbort, { once: true })
        cleanups.push(() => options.abortSignal?.removeEventListener("abort", onAbort))
      }
    }

    // Timeout
    if (options.timeoutMs && options.timeoutMs > 0) {
      const timer = setTimeout(
        () => controller.abort(new TimeoutError(options.timeoutMs!)),
        options.timeoutMs,
      )
      cleanups.push(() => clearTimeout(timer))
    }

    return {
      signal: controller.signal,
      cleanup: () => cleanups.forEach((fn) => fn()),
    }
  }
}
