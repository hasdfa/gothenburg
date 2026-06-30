import { spawn, type ChildProcess } from "node:child_process"
import { mkdir } from "node:fs/promises"
import { Readable, Writable } from "node:stream"
import type { AcpDistribution, RunEvent, RunStopReason } from "@gothenburg/protocol"
import type { Repos } from "./Repos.js"
import { now, randomId } from "../lib/ids.js"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

type RunListener = (event: RunEvent) => void

type RunHandle = {
  runId: string
  process: ChildProcess
  sessionId: string | null
  listeners: Set<RunListener>
  cancelled: boolean
  activeMessageId: string | null
  toolCallToMessage: Map<string, string>
  toolCallStartedAt: Map<string, number>
  /**
   * True while session/load is replaying history. Updates received during
   * this window are the agent's recap of the prior session — we already
   * have that data persisted, so we drop them on the floor.
   */
  replayingHistory: boolean
}

type SettledListener = (runId: string, status: "completed" | "failed") => void

export class AcpClientPool {
  private runs = new Map<string, RunHandle>()
  private repos: Repos
  private settledListeners = new Set<SettledListener>()

  constructor(repos: Repos) {
    this.repos = repos
  }

  /**
   * Global hook fired whenever any run reaches a terminal state (completed or
   * failed/cancelled). Unlike `subscribe`, this is not tied to a specific run
   * handle, so listeners registered here never miss an event due to the
   * handle-creation race. The Scheduler uses this to re-evaluate the board.
   */
  onSettled(listener: SettledListener): () => void {
    this.settledListeners.add(listener)
    return () => this.settledListeners.delete(listener)
  }

  subscribe(runId: string, listener: RunListener): () => void {
    const handle = this.runs.get(runId)
    if (handle) handle.listeners.add(listener)
    return () => {
      const h = this.runs.get(runId)
      if (h) h.listeners.delete(listener)
    }
  }

  hasRun(runId: string): boolean {
    return this.runs.has(runId)
  }

  async startRun(input: {
    runId: string
    agentId: string
    issueId: string
    rolePrompt: string
    issueTitle: string
    issueDescription: string
    userPrompt: string
    distribution: AcpDistribution
    envOverrides: Record<string, string>
    argsOverrides: string[]
    mcpServers: Array<{ name: string; command: string; args: string[]; env: Record<string, string> }>
    companyId: string
    /**
     * If set, attempt to resume this prior ACP session via session/load instead
     * of creating a new one. Falls back to session/new transparently if the
     * agent doesn't advertise loadSession or the load call rejects.
     */
    priorSessionId?: string | null
    /**
     * Human messages that were posted to the issue after the prior run's
     * endedAt. Injected into the new session/prompt so the agent sees what
     * happened while it wasn't watching.
     */
    sinceMessages?: Array<{ authorId: string; content: string; createdAt: string }>
    /** Markdown snapshot of the team + available configurations. Injected into the prompt. */
    teamSnapshot?: string
    /**
     * Markdown summary of what this issue's completed `blocks` dependencies
     * produced. Injected into the prompt so a worker inherits upstream outputs
     * (e.g. research feeding the brand task) without having to read_issue.
     */
    dependencyContext?: string
  }): Promise<void> {
    const { runId } = input

    const cwd = await this.ensureWorkspace(input.companyId, input.runId)
    const proc = this.spawnAgent(input.distribution, input.envOverrides, input.argsOverrides, cwd)

    const handle: RunHandle = {
      runId,
      process: proc,
      sessionId: null,
      listeners: new Set(),
      cancelled: false,
      activeMessageId: null,
      toolCallToMessage: new Map(),
      toolCallStartedAt: new Map(),
      replayingHistory: false,
    }
    this.runs.set(runId, handle)

    proc.on("error", (err) => {
      this.emitFailure(runId, `Process error: ${err.message}`)
    })

    proc.on("exit", (code) => {
      const h = this.runs.get(runId)
      if (!h) return
      if (h.cancelled) return
      const run = this.repos.runs.get(runId)
      if (run && run.status === "running") {
        this.emitFailure(runId, `ACP process exited with code ${code}`)
      }
    })

    this.bridgeJsonRpc(handle, input).catch((err) => {
      this.emitFailure(runId, err instanceof Error ? err.message : String(err))
    })
  }

  async cancelRun(runId: string): Promise<void> {
    const handle = this.runs.get(runId)
    if (!handle) return
    handle.cancelled = true
    if (handle.sessionId) {
      this.sendNotification(handle, "session/cancel", { sessionId: handle.sessionId })
    }
    setTimeout(() => {
      try {
        if (!handle.process.killed) handle.process.kill("SIGTERM")
      } catch {
        // ignored
      }
    }, 5000)

    const run = this.repos.runs.get(runId)
    this.repos.runs.finish(runId, "cancelled", "cancelled", null)
    if (run) this.repos.agents.setStatus(run.agentId, "idle")
    this.emit(runId, {
      type: "run_completed",
      runId,
      stopReason: "cancelled",
      timestamp: now(),
    })
    this.runs.delete(runId)
  }

  private async ensureWorkspace(companyId: string, runId?: string): Promise<string> {
    const base = process.env.PAPERCLIP_WORKSPACE_ROOT
      ? join(process.env.PAPERCLIP_WORKSPACE_ROOT, companyId)
      : join(homedir(), ".paperclip", "workspaces", companyId)
    // Workers share the company workspace by default so they can build on each
    // other's files (and OpenViking for memory). Set PAPERCLIP_ISOLATE_RUNS=1 to
    // give each run its own subdir — prevents parallel-write collisions for code
    // tasks, at the cost of cross-worker file sharing (use the kb bridge then).
    const dir = runId && process.env.PAPERCLIP_ISOLATE_RUNS === "1" ? join(base, "runs", runId) : base
    await mkdir(dir, { recursive: true })
    return dir
  }

  private spawnAgent(
    distribution: AcpDistribution,
    envOverrides: Record<string, string>,
    argsOverrides: string[],
    cwd: string
  ): ChildProcess {
    if (!distribution.npx) {
      throw new Error("Only npx distribution is supported in MVP")
    }
    const args = [
      "--yes",
      distribution.npx.package,
      ...(distribution.npx.args ?? []),
      ...argsOverrides,
    ]
    return spawn("npx", args, {
      cwd,
      env: { ...process.env, ...envOverrides },
      stdio: ["pipe", "pipe", "pipe"],
    })
  }

  private nextRpcId = 1
  private pendingRpc = new Map<number, { resolve: (v: any) => void; reject: (e: any) => void }>()

  private async bridgeJsonRpc(
    handle: RunHandle,
    input: {
      runId: string
      agentId: string
      issueId: string
      rolePrompt: string
      issueTitle: string
      issueDescription: string
      userPrompt: string
      mcpServers: Array<{ name: string; command: string; args: string[]; env: Record<string, string> }>
      companyId: string
      priorSessionId?: string | null
      sinceMessages?: Array<{ authorId: string; content: string; createdAt: string }>
      teamSnapshot?: string
      dependencyContext?: string
    }
  ): Promise<void> {
    const stdout = handle.process.stdout
    const stderr = handle.process.stderr
    if (!stdout || !stderr) throw new Error("Subprocess missing stdio")

    let buffer = ""
    stdout.setEncoding("utf8")
    stdout.on("data", (chunk: string) => {
      buffer += chunk
      let idx
      while ((idx = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, idx).trim()
        buffer = buffer.slice(idx + 1)
        if (!line) continue
        // While session/load is replaying, the agent re-emits a session/update
        // notification per past message + tool call. Skipping the JSON.parse
        // for those lines saves real CPU on long sessions. Responses (lines
        // with `"id":`) are never notifications — let those through unchanged.
        if (
          handle.replayingHistory &&
          line.includes('"method":"session/update"')
        ) {
          continue
        }
        try {
          const msg = JSON.parse(line)
          this.handleRpcMessage(handle, msg, input)
        } catch {
          // non-JSON output — silently dropped
        }
      }
    })

    stderr.setEncoding("utf8")
    stderr.on("data", (chunk: string) => {
      // capture for diagnostics; could log to a per-run file
      if (process.env.PAPERCLIP_DEBUG_ACP === "1") {
        process.stderr.write(`[acp ${handle.runId}] ${chunk}`)
      }
    })

    try {
      const initResponse = await this.sendRequest(handle, "initialize", {
        protocolVersion: 1,
        clientCapabilities: {
          fs: { readTextFile: true, writeTextFile: true },
          terminal: false,
        },
      })
      const canLoadSession = initResponse?.agentCapabilities?.loadSession === true

      const cwd = await this.ensureWorkspace(input.companyId, input.runId)
      const viking = vikingMcpEntry({ companyId: input.companyId })
      const browser = browserMcpEntry({ companyId: input.companyId, agentId: input.agentId })
      const mcpServers = [
        platformMcpEntry({
          apiBase: process.env.PAPERCLIP_INTERNAL_API_BASE ?? "http://localhost:3001/api",
          agentId: input.agentId,
          issueId: input.issueId,
          companyId: input.companyId,
        }),
        ...(viking ? [viking] : []),
        ...(browser ? [browser] : []),
        ...input.mcpServers.map((m) => ({
          name: m.name,
          command: m.command,
          args: m.args,
          env: Object.entries(m.env).map(([name, value]) => ({ name, value })),
        })),
      ]

      const resumed =
        input.priorSessionId && canLoadSession
          ? await this.tryResume(handle, input.runId, input.priorSessionId, cwd, mcpServers)
          : null

      const sessionId =
        resumed ??
        (await this.sendRequest(handle, "session/new", { cwd, mcpServers })).sessionId

      handle.sessionId = sessionId
      this.repos.runs.setSession(input.runId, sessionId)

      const promptText = buildPromptText({
        resumed: resumed != null,
        rolePrompt: input.rolePrompt,
        issueTitle: input.issueTitle,
        issueDescription: input.issueDescription,
        userPrompt: input.userPrompt,
        sinceMessages: input.sinceMessages ?? [],
        teamSnapshot: input.teamSnapshot,
        dependencyContext: input.dependencyContext,
      })

      const promptResponse = await this.sendRequest(handle, "session/prompt", {
        sessionId,
        prompt: [{ type: "text", text: promptText }],
      })

      const stopReason = (promptResponse?.stopReason ?? "end_turn") as RunStopReason
      this.repos.runs.finish(input.runId, "completed", stopReason, null)
      this.repos.agents.setStatus(input.agentId, "idle")
      if (handle.activeMessageId) {
        this.repos.messages.finalizeBlocks(handle.activeMessageId)
      }
      // Move the issue from in_progress → in_review so a human/reviewer signs off
      // before it moves to done. We only flip if the issue is still in_progress
      // — if the user moved it elsewhere mid-run we respect that.
      const issue = this.repos.issues.get(input.issueId)
      if (issue && issue.status === "in_progress") {
        this.repos.issues.update(issue.id, { status: "in_review" })
      }
      this.emit(input.runId, {
        type: "run_completed",
        runId: input.runId,
        stopReason,
        timestamp: now(),
      })
    } catch (err) {
      this.emitFailure(input.runId, err instanceof Error ? err.message : String(err))
    } finally {
      try { handle.process.kill("SIGTERM") } catch { /* ignored */ }
      this.runs.delete(input.runId)
    }
  }

  private sendRequest(handle: RunHandle, method: string, params: any): Promise<any> {
    return new Promise((resolve, reject) => {
      const id = this.nextRpcId++
      this.pendingRpc.set(id, { resolve, reject })
      const message = JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n"
      handle.process.stdin?.write(message)
    })
  }

  private sendNotification(handle: RunHandle, method: string, params: any): void {
    const message = JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n"
    handle.process.stdin?.write(message)
  }

  private sendResponse(handle: RunHandle, id: number, result: any): void {
    const message = JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n"
    handle.process.stdin?.write(message)
  }

  /** Resume a prior ACP session. Returns the loaded sessionId, or null if load failed. */
  private async tryResume(
    handle: RunHandle,
    runId: string,
    priorSessionId: string,
    cwd: string,
    mcpServers: ReadonlyArray<{ name: string; command: string; args: string[]; env: Array<{ name: string; value: string }> }>
  ): Promise<string | null> {
    handle.replayingHistory = true
    try {
      const loaded = await this.sendRequest(handle, "session/load", {
        sessionId: priorSessionId,
        cwd,
        mcpServers,
      })
      return loaded?.sessionId ?? priorSessionId
    } catch (err) {
      console.warn(
        `[acp ${runId}] session/load failed for ${priorSessionId}, falling back to session/new:`,
        err instanceof Error ? err.message : err
      )
      return null
    } finally {
      handle.replayingHistory = false
    }
  }

  private handleRpcMessage(
    handle: RunHandle,
    msg: any,
    input: { runId: string; issueId: string; agentId: string }
  ): void {
    if (msg.id !== undefined && (msg.result !== undefined || msg.error !== undefined)) {
      // response to a request
      const pending = this.pendingRpc.get(msg.id)
      if (!pending) return
      this.pendingRpc.delete(msg.id)
      if (msg.error) pending.reject(new Error(msg.error.message ?? "rpc error"))
      else pending.resolve(msg.result)
      return
    }

    // notification or request from agent
    const method = msg.method
    if (!method) return

    if (method === "session/update") {
      this.handleSessionUpdate(handle, msg.params, input)
      return
    }

    if (method === "session/request_permission") {
      // MVP: auto-approve. The selected optionId MUST be one the agent actually
      // offered in `params.options` — returning a made-up id (e.g. a literal
      // "allow") is treated as a denial by some adapters (codex-acp), which then
      // cancels the tool call. Prefer an allow-kind option, widest scope first.
      if (msg.id !== undefined) {
        const options: Array<{ optionId?: string; kind?: string }> = msg.params?.options ?? []
        const pick =
          options.find((o) => o.kind === "allow_always") ??
          options.find((o) => o.kind === "allow_once") ??
          options.find((o) => o.kind?.startsWith("allow")) ??
          options[0]
        this.sendResponse(handle, msg.id, {
          outcome: { outcome: "selected", optionId: pick?.optionId ?? "allow" },
        })
      }
      return
    }

    if (method === "fs/read_text_file" || method === "fs/write_text_file") {
      // MVP: respond with empty result; the agent has direct fs via its own tools
      if (msg.id !== undefined) {
        this.sendResponse(handle, msg.id, {})
      }
      return
    }

    // any other request: respond with empty result so we don't deadlock
    if (msg.id !== undefined) {
      this.sendResponse(handle, msg.id, {})
    }
  }

  private handleSessionUpdate(
    handle: RunHandle,
    params: any,
    input: { runId: string; issueId: string; agentId: string }
  ): void {
    // While session/load is replaying history, the agent re-sends the prior
    // conversation as session/update notifications. We already have all of
    // that persisted, so dropping replay updates avoids creating duplicate
    // messages and tool calls in the DB.
    if (handle.replayingHistory) return

    const update = params?.update
    if (!update) return
    const sessionUpdate = update.sessionUpdate

    if (sessionUpdate === "agent_message_chunk") {
      this.ensureActiveMessage(handle, input)
      const text = this.extractText(update.content)
      if (handle.activeMessageId && text) {
        this.repos.messages.appendTextChunk(handle.activeMessageId, text)
        this.emit(input.runId, {
          type: "message_chunk",
          runId: input.runId,
          messageId: handle.activeMessageId,
          delta: text,
          timestamp: now(),
        })
      }
      return
    }

    if (sessionUpdate === "agent_thought_chunk") {
      this.ensureActiveMessage(handle, input)
      const text = this.extractText(update.content)
      if (handle.activeMessageId && text) {
        this.repos.messages.appendThoughtChunk(handle.activeMessageId, text)
        this.emit(input.runId, {
          type: "message_chunk",
          runId: input.runId,
          messageId: handle.activeMessageId,
          delta: text,
          timestamp: now(),
        })
      }
      return
    }

    if (sessionUpdate === "tool_call") {
      this.ensureActiveMessage(handle, input)
      const messageId = handle.activeMessageId
      if (!messageId) return
      const toolCallId = update.toolCallId ?? randomId("tc")
      handle.toolCallToMessage.set(toolCallId, messageId)
      handle.toolCallStartedAt.set(toolCallId, Date.now())
      this.repos.messages.upsertToolCall({
        id: toolCallId,
        messageId,
        name: update.title ?? update.kind ?? "tool",
        input: update.rawInput ?? update.locations ?? null,
      })
      this.repos.messages.addToolCallBlock(messageId, toolCallId)
      this.repos.runs.incrementToolCallCount(input.runId)
      this.emit(input.runId, {
        type: "tool_call_started",
        runId: input.runId,
        toolCallId,
        name: update.title ?? update.kind ?? "tool",
        input: update.rawInput ?? null,
        timestamp: now(),
      })
      return
    }

    if (sessionUpdate === "tool_call_update") {
      const toolCallId = update.toolCallId
      if (!toolCallId) return
      const messageId = handle.toolCallToMessage.get(toolCallId)
      if (!messageId) return
      const startedAt = handle.toolCallStartedAt.get(toolCallId) ?? Date.now()
      const durationMs = Date.now() - startedAt
      const status = update.status

      if (status === "completed") {
        this.repos.messages.upsertToolCall({
          id: toolCallId,
          messageId,
          name: update.title ?? "tool",
          input: update.rawInput ?? null,
          output: update.rawOutput ?? update.content ?? null,
          durationMs,
          success: true,
        })
        this.repos.messages.finalizeBlockByToolCall(messageId, toolCallId)
        this.emit(input.runId, {
          type: "tool_call_completed",
          runId: input.runId,
          toolCallId,
          output: update.rawOutput ?? update.content ?? null,
          durationMs,
          timestamp: now(),
        })
      } else if (status === "failed") {
        this.repos.messages.upsertToolCall({
          id: toolCallId,
          messageId,
          name: update.title ?? "tool",
          input: update.rawInput ?? null,
          output: null,
          durationMs,
          success: false,
          error: update.rawOutput?.error ?? "tool_failed",
        })
        this.repos.messages.finalizeBlockByToolCall(messageId, toolCallId)
        this.emit(input.runId, {
          type: "tool_call_failed",
          runId: input.runId,
          toolCallId,
          error: update.rawOutput?.error ?? "tool_failed",
          durationMs,
          timestamp: now(),
        })
      }
      return
    }

    if (sessionUpdate === "plan") {
      this.ensureActiveMessage(handle, input)
      if (!handle.activeMessageId) return
      const entries = (update.entries ?? []).map((entry: any) => ({
        priority: entry.priority ?? "medium",
        content: entry.content ?? "",
        status: entry.status,
      }))
      this.repos.messages.addPlanBlock(handle.activeMessageId, entries)
      // Plan blocks complete immediately on emission — they are atomic.
      // We still emit a chunk-style event so the dashboard refreshes.
      this.emit(input.runId, {
        type: "message_chunk",
        runId: input.runId,
        messageId: handle.activeMessageId,
        delta: "",
        timestamp: now(),
      })
      return
    }
  }

  private ensureActiveMessage(handle: RunHandle, input: { runId: string; issueId: string; agentId: string }): void {
    if (handle.activeMessageId) return
    const message = this.repos.messages.create({
      issueId: input.issueId,
      authorId: input.agentId,
      authorType: "agent",
      content: "",
    })
    handle.activeMessageId = message.id
    this.emit(input.runId, {
      type: "message_started",
      runId: input.runId,
      messageId: message.id,
      issueId: input.issueId,
      timestamp: now(),
    })
  }

  private extractText(content: any): string {
    if (!content) return ""
    if (typeof content === "string") return content
    if (content.type === "text") return content.text ?? ""
    if (Array.isArray(content)) return content.map((c) => this.extractText(c)).join("")
    if (content.text) return content.text
    return ""
  }

  private emit(runId: string, event: RunEvent): void {
    this.repos.runs.appendEvent(runId, event)
    // Fan terminal events out to global settled-listeners first, before the
    // handle is torn down. `run_completed` covers both success and cancellation
    // (cancel emits run_completed with stopReason "cancelled"); run_failed is
    // the error path. The Scheduler treats cancelled/failed the same: re-evaluate.
    if (event.type === "run_completed" || event.type === "run_failed") {
      const status = event.type === "run_completed" ? "completed" : "failed"
      for (const listener of this.settledListeners) {
        try {
          listener(runId, status)
        } catch {
          // ignored
        }
      }
    }
    const handle = this.runs.get(runId)
    if (!handle) return
    for (const listener of handle.listeners) {
      try {
        listener(event)
      } catch {
        // ignored
      }
    }
  }

  private emitFailure(runId: string, error: string): void {
    const run = this.repos.runs.get(runId)
    this.repos.runs.finish(runId, "failed", null, error)
    if (run) this.repos.agents.setStatus(run.agentId, "error")
    this.emit(runId, {
      type: "run_failed",
      runId,
      error,
      timestamp: now(),
    })
    this.runs.delete(runId)
  }
}

type SinceMessage = { authorId: string; content: string; createdAt: string }

/**
 * Resolve the absolute path of the platform MCP server entry. Lives next to
 * this file under `platform-mcp/server.ts`. In dev we spawn it via the `tsx`
 * binary (a backend devDependency) so the ACP subprocess can run TypeScript
 * directly even when its cwd is the agent's company workspace (where tsx
 * isn't on the module-resolution path). In production (after `pnpm build`)
 * the compiled artifact lives at `dist/services/platform-mcp/server.js` and
 * we use plain node.
 */
const __HERE = dirname(fileURLToPath(import.meta.url))
const PLATFORM_MCP_TS = resolve(__HERE, "platform-mcp/server.ts")
const PLATFORM_MCP_JS = resolve(__HERE, "platform-mcp/server.js")
const VIKING_MCP_TS = resolve(__HERE, "viking-mcp/server.ts")
const VIKING_MCP_JS = resolve(__HERE, "viking-mcp/server.js")
const BROWSER_MCP_TS = resolve(__HERE, "browser-mcp/server.ts")
const BROWSER_MCP_JS = resolve(__HERE, "browser-mcp/server.js")
// `__HERE` is either `apps/backend/src/services` (dev) or `apps/backend/dist/services` (prod).
// The tsx binary lives at `apps/backend/node_modules/.bin/tsx` either way.
const TSX_BIN = resolve(__HERE, "..", "..", "node_modules", ".bin", "tsx")

const platformMcpEntry = (cfg: {
  apiBase: string
  agentId: string
  issueId: string
  companyId: string
}): {
  name: string
  command: string
  args: string[]
  env: Array<{ name: string; value: string }>
} => {
  const isCompiled = __HERE.includes(`${process.platform === "win32" ? "\\" : "/"}dist${process.platform === "win32" ? "\\" : "/"}`)
  const command = isCompiled ? process.execPath : TSX_BIN
  const args = [isCompiled ? PLATFORM_MCP_JS : PLATFORM_MCP_TS]
  return {
    name: "paperclip",
    command,
    args,
    env: [
      { name: "PAPERCLIP_API_BASE", value: cfg.apiBase },
      { name: "PAPERCLIP_AGENT_ID", value: cfg.agentId },
      { name: "PAPERCLIP_ISSUE_ID", value: cfg.issueId },
      { name: "PAPERCLIP_COMPANY_ID", value: cfg.companyId },
    ],
  }
}

/**
 * Per-project knowledge bridge (Milestone 2). Returns an MCP server entry that
 * gives the agent kb_search/kb_read/kb_write over a self-hosted OpenViking,
 * scoped to this company's prefix — or null when OpenViking isn't configured
 * (PAPERCLIP_VIKING_BASE_URL unset), so the feature is opt-in.
 */
const vikingMcpEntry = (cfg: {
  companyId: string
}): { name: string; command: string; args: string[]; env: Array<{ name: string; value: string }> } | null => {
  const baseUrl = process.env.PAPERCLIP_VIKING_BASE_URL
  if (!baseUrl) return null
  const isCompiled = __HERE.includes(`${process.platform === "win32" ? "\\" : "/"}dist${process.platform === "win32" ? "\\" : "/"}`)
  return {
    name: "viking-kb",
    command: isCompiled ? process.execPath : TSX_BIN,
    args: [isCompiled ? VIKING_MCP_JS : VIKING_MCP_TS],
    env: [
      { name: "VIKING_BASE_URL", value: baseUrl },
      { name: "VIKING_API_KEY", value: process.env.PAPERCLIP_VIKING_API_KEY ?? "" },
      { name: "VIKING_PROJECT_PREFIX", value: `viking://resources/${cfg.companyId}/` },
    ],
  }
}

/**
 * Per-agent browser actuator (opt-in via PAPERCLIP_BROWSER_ENABLED=1). Each
 * (company, agent) gets its own persistent Chrome profile, so the agent keeps
 * its own logged-in sessions. Steel.dev creds are passed through for the cloud
 * fallback. Returns null when browsing is disabled.
 */
const browserMcpEntry = (cfg: {
  companyId: string
  agentId: string
}): { name: string; command: string; args: string[]; env: Array<{ name: string; value: string }> } | null => {
  if (process.env.PAPERCLIP_BROWSER_ENABLED !== "1") return null
  const isCompiled = __HERE.includes(`${process.platform === "win32" ? "\\" : "/"}dist${process.platform === "win32" ? "\\" : "/"}`)
  const pass = (name: string) => ({ name, value: process.env[name] ?? "" })
  return {
    name: "browser",
    command: isCompiled ? process.execPath : TSX_BIN,
    args: [isCompiled ? BROWSER_MCP_JS : BROWSER_MCP_TS],
    env: [
      { name: "PAPERCLIP_COMPANY_ID", value: cfg.companyId },
      { name: "PAPERCLIP_AGENT_ID", value: cfg.agentId },
      pass("BROWSER_PROFILE_ROOT"),
      pass("BROWSER_HEADLESS"),
      pass("STEEL_API_KEY"),
      pass("STEEL_MODE"),
    ],
  }
}

const formatSinceMessages = (msgs: ReadonlyArray<SinceMessage>): string =>
  msgs.map((m) => `- ${m.authorId} at ${m.createdAt}:\n  ${m.content}`).join("\n")

const buildPromptText = (input: {
  resumed: boolean
  rolePrompt: string
  issueTitle: string
  issueDescription: string
  userPrompt: string
  sinceMessages: ReadonlyArray<SinceMessage>
  teamSnapshot?: string
  dependencyContext?: string
}): string => {
  const {
    resumed,
    rolePrompt,
    issueTitle,
    issueDescription,
    userPrompt,
    sinceMessages,
    teamSnapshot,
    dependencyContext,
  } = input
  const issueBlock = `# Issue\n${issueTitle}\n\n${issueDescription}`
  const requestBlock = `# Request\n${userPrompt}`
  const dependencyBlock = dependencyContext ? dependencyContext : null

  if (resumed) {
    const replies = sinceMessages.length
      ? formatSinceMessages(sinceMessages)
      : "(no new messages since your last reply)"
    return [
      "# Continuing previous session",
      `Since your last reply, the user added:\n${replies}`,
      teamSnapshot,
      issueBlock,
      dependencyBlock,
      requestBlock,
    ]
      .filter(Boolean)
      .join("\n\n")
  }

  const followups = sinceMessages.length
    ? `# Recent follow-up messages from the user\n${formatSinceMessages(sinceMessages)}`
    : null
  return [
    rolePrompt && `# Your role\n${rolePrompt}`,
    teamSnapshot,
    issueBlock,
    dependencyBlock,
    followups,
    requestBlock,
  ]
    .filter(Boolean)
    .join("\n\n")
}
