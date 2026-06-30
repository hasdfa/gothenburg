import type { Router, RouteContext } from "../lib/router.js"
import { sendError, sendJson } from "../lib/router.js"
import { decodeBody } from "../lib/validate.js"
import type { Repos } from "../services/Repos.js"
import type { AcpRegistryService } from "../services/AcpRegistry.js"
import type { AcpClientPool } from "../services/AcpClientPool.js"
import type { Scheduler } from "../services/Scheduler.js"
import { deliverRoot } from "../services/delivery.js"
import {
  AUTOPILOT_LABEL,
  BOARD_ASSIGNEE_ID,
  IssueBulkDeleteBody,
  IssueBulkUpdateBody,
  IssueCreateBody,
  IssueDuplicateBody,
  IssueRelationCreateBody,
  IssueReorderBody,
  IssueUpdateBody,
  type Issue,
  type IssueStatus,
  type Priority,
  type RunEvent,
} from "@gothenburg/protocol"

/**
 * Compose a small markdown snapshot of the company's people and configurations,
 * shaped like an A2A AgentCard list. Injected into every run's prompt so agents
 * know who they can delegate to / propose hires using which configurations.
 */
const buildTeamSnapshot = (
  repos: Repos,
  companyId: string,
  selfAgentId: string
): string => {
  const agents = repos.agents.list(companyId)
  const configs = repos.agentConfigurations.list(companyId)
  const agentById = new Map(agents.map((a) => [a.id, a]))

  const teamLines = agents.map((a) => {
    const reportsTo = a.reportsTo ? agentById.get(a.reportsTo)?.name ?? a.reportsTo : "—"
    const self = a.id === selfAgentId ? " (you)" : ""
    return `- ${a.id}  ${a.name}${self}  role=${a.role}  status=${a.status}  reportsTo=${reportsTo}`
  })

  const configLines = configs.map(
    (c) => `- ${c.id}  ${c.name}  registry=${c.registryAgentId}@${c.registryVersion}`
  )

  return [
    `# Your team`,
    teamLines.length ? teamLines.join("\n") : "(none yet)",
    "",
    `# Available agent configurations (for propose_hire)`,
    configLines.length ? configLines.join("\n") : "(none configured)",
  ].join("\n")
}
import type { IssueListFilter } from "../repos/issues.js"

/** Instruction handed to an orchestrator agent to do intake + plan (not execute). */
const DECOMPOSE_PROMPT =
  "You are the orchestrator for this objective. FIRST do intake: research what accomplishing it " +
  "actually requires, and split it into what YOU can do autonomously vs. the MINIMAL things you need " +
  "FROM the human (credentials/logins, key decisions, brand assets, budgets). " +
  "Model anything you need from the human as its OWN sub-task with suggestedAssigneeId set to " +
  "'human-board' — describe exactly what to provide in that task's description — and add a blocks edge " +
  "from each such human task to the agent sub-tasks that depend on it, so work waits on the board until " +
  "the human delivers it. Keep human tasks to the minimum. Also decide the concrete DELIVERABLES the " +
  "human expects at the end. Then add 2–6 concrete agent sub-tasks. " +
  "For each sub-task give a short title and a one-line description, and (when sensible) assign it to a " +
  "teammate from the team snapshot using their agent id as suggestedAssigneeId. Capture dependencies as " +
  "edges: if sub-task X must finish before sub-task Y can start, add an edge {fromIndex: X, toIndex: Y}. " +
  "Sub-tasks with no incoming edge run in parallel, so only add edges that are truly required. " +
  "Give each sub-task a one-line acceptanceCriteria stating how to tell it's done. " +
  "Prefer partitioning files so parallel sub-tasks never write the same file; if an overlap is " +
  "unavoidable, either add a blocks edge to serialize them or tell those sub-tasks to use " +
  "acquire_file_lock / release_file_lock around the shared write. " +
  "Call the propose_plan tool exactly once with your nodes, edges, requiredFromUser, and deliverables, then stop. " +
  "Do NOT implement any of the work yourself — your only job is to propose the plan for human approval."

/** Instruction handed to an orchestrator when its children are all complete. */
const AGGREGATE_PROMPT =
  "All sub-tasks of this issue are complete. Review their outcomes — use read_issue on the sub-tasks " +
  "to see what each produced — then call propose_merge exactly once with a concise integration summary: " +
  "what was accomplished across the sub-tasks and whether the original objective is met. Do NOT start any " +
  "new work; only summarize for the human's final approval, then stop."

/** Handed to an orchestrator/CEO when a delegated sub-task fails past its retries. */
const RECOVER_PROMPT =
  "A sub-task you are responsible for has FAILED repeatedly and automatic retries are exhausted. " +
  "Use read_issue to review it, then recover in the cheapest way that works: if it's a quick fix, " +
  "complete the sub-task yourself now; if it needs breaking down, call propose_plan to split THIS " +
  "issue into smaller sub-tasks; if it is genuinely blocked, call add_comment explaining the blocker " +
  "for a human. Then stop."

/** Handed to an independent reviewer to check a completed card against its acceptance criteria. */
const VERIFY_PROMPT =
  "You are independently verifying whether a completed sub-task meets its acceptance criteria. " +
  "Do NOT do, redo, or fix the work yourself. Use read_issue to review the sub-task and everything it " +
  "produced — its comments and any artifacts/files it references. Judge strictly and adversarially " +
  "against the acceptance criteria: if the core deliverable was not actually produced (e.g. an account, " +
  "store, page, or file that does not exist, or the worker reported a blocker), it does NOT meet the " +
  "criteria. Call submit_verification exactly once — met=true only if the acceptance criteria are " +
  "genuinely satisfied, otherwise met=false with a one-line reason naming what is missing — then stop."

export type HandlerHooks = {
  /** Called after companies CRUD mutates the company list. */
  onCompaniesChanged?: () => void
  /** Autonomous-orchestration engine (Milestone 1). When present, it is wired
   *  to the run-starter and the pool's settled hook, and the orchestration
   *  routes are registered. */
  scheduler?: Scheduler
}

export const registerHandlers = (
  router: Router,
  repos: Repos,
  registry: AcpRegistryService,
  pool: AcpClientPool,
  hooks: HandlerHooks = {}
) => {
  class HttpError extends Error {
    status: number
    code: string
    constructor(status: number, code: string, message: string) {
      super(message)
      this.status = status
      this.code = code
    }
  }

  const handleHttpError = (ctx: RouteContext, err: unknown): boolean => {
    if (err instanceof HttpError) {
      sendError(ctx.res, err.status, err.code, err.message)
      return true
    }
    return false
  }

  // Throws on cross-company reference (a strong signal of a client bug).
  // Passes null/undefined through unchanged so callers can chain `if (id)` checks.
  const requireSameCompany = <T extends { companyId: string } | null | undefined>(
    ref: T,
    expected: string,
    label: string
  ): T => {
    if (ref && ref.companyId !== expected) {
      throw new HttpError(400, "cross_company_reference", `${label} belongs to a different company`)
    }
    return ref
  }

  // Throwing lookup-and-ownership check. Cross-company access surfaces as a
  // 404 (not 403) to avoid leaking existence to a curious caller.
  const requireOwned = <T extends { companyId: string }>(
    entity: T | null | undefined,
    companyId: string,
    label: string
  ): T => {
    if (!entity || entity.companyId !== companyId) {
      throw new HttpError(404, "not_found", `${label} not found`)
    }
    return entity
  }

  // Non-throwing variant: writes the 404 and returns null. Handler must
  // early-return when this returns null.
  const findOwned = <T extends { companyId: string }>(
    ctx: RouteContext,
    entity: T | null | undefined,
    label: string
  ): T | null => {
    if (!entity || entity.companyId !== ctx.companyId) {
      sendError(ctx.res, 404, "not_found", `${label} not found`)
      return null
    }
    return entity
  }

  /**
   * Attempt to start a run for an agent on an issue.
   * Returns the run on success, or a structured reason for skipping.
   *
   * Issue-status gating depends on the trigger:
   *   - "auto":   only `todo` issues fire. `backlog` is intentionally excluded — the agent
   *               shouldn't grab work that hasn't been triaged yet. `in_progress`,
   *               `in_review`, `done`, `cancelled` are also skipped to avoid duplicate work.
   *   - "manual": any non-terminal status is fine (`backlog`, `todo`, `in_progress`,
   *               `in_review`). `done` and `cancelled` are blocked to keep history clean.
   *
   * On success the issue moves to `in_progress`; the caller doesn't have to do this.
   * The matching transition to `in_review` happens in AcpClientPool when the run
   * completes successfully — failures and cancellations leave the issue in_progress
   * so the user can see what was incomplete.
   */
  // The concluding output of an issue, for handing to a dependent task: the
  // text of its last non-system message (an agent's final summary, or — for a
  // human-board task — the human's decision). Empty when nothing was recorded.
  const issueOutputText = (issueId: string): string => {
    const msgs = repos.messages.listByIssue(issueId).filter((m) => m.authorType !== "system")
    const last = msgs[msgs.length - 1]
    if (!last) return ""
    const blockText = (last.blocks ?? [])
      .filter((b): b is Extract<typeof b, { type: "text" }> => b.type === "text")
      .map((b) => b.content)
      .join("")
      .trim()
    return (blockText || last.content || "").trim()
  }

  // Markdown summary of what an issue's completed `blocks` predecessors produced,
  // so a worker inherits upstream outputs (research feeding brand, brand feeding
  // the build) instead of having to know to read_issue. Returns undefined when
  // the issue has no resolved dependencies.
  const buildDependencyContext = (issue: { id: string }): string | undefined => {
    const deps = repos.issueRelations
      .listResolved(issue.id)
      .filter((r) => r.type === "blocked_by" && (r.issue.status === "done" || r.issue.status === "cancelled"))
      .map((r) => r.issue)
    if (deps.length === 0) return undefined
    const sections = deps.map((d) => {
      const out = issueOutputText(d.id).slice(0, 1800)
      return `## ${d.identifier}: ${d.title}\n${out || "(no text summary recorded — see this issue and the shared workspace for its artifacts.)"}`
    })
    return (
      "# Inputs from completed dependencies\n" +
      "These upstream sub-tasks finished before yours. Build directly on their output — do not redo, ignore, or contradict it (e.g. honor the chosen product, brand, and decisions below).\n\n" +
      sections.join("\n\n")
    )
  }

  const tryStartRun = (
    companyId: string,
    agentId: string,
    issueIdentifier: string,
    options: { prompt?: string; trigger?: "manual" | "auto" } = {}
  ):
    | { ok: true; run: ReturnType<typeof repos.runs.create> }
    | { ok: false; code: string; message: string } => {
    const trigger = options.trigger ?? "manual"
    const agent = repos.agents.get(agentId)
    if (!agent) return { ok: false, code: "not_found", message: "agent not found" }
    if (agent.companyId !== companyId) {
      return { ok: false, code: "cross_company_reference", message: "agent belongs to a different company" }
    }
    if (!agent.agentConfigurationId) {
      return {
        ok: false,
        code: "missing_configuration",
        message: "agent has no agentConfigurationId",
      }
    }
    const config = repos.agentConfigurations.get(agent.agentConfigurationId)
    if (!config) {
      return {
        ok: false,
        code: "missing_configuration",
        message: "agent configuration not found",
      }
    }
    if (agent.status === "running") return { ok: false, code: "busy", message: "agent is already running" }
    if (agent.status === "paused") return { ok: false, code: "paused", message: "agent is paused" }
    if (agent.status === "error") return { ok: false, code: "errored", message: "agent is in error state" }

    const issue = repos.issues.get(issueIdentifier) ?? repos.issues.getByIdentifier(issueIdentifier)
    if (!issue) return { ok: false, code: "not_found", message: "issue not found" }
    if (issue.companyId !== companyId) {
      return { ok: false, code: "cross_company_reference", message: "issue belongs to a different company" }
    }

    if (trigger === "auto") {
      if (issue.status !== "todo") {
        return {
          ok: false,
          code: "not_eligible_status",
          message: `auto-run only fires for todo issues (current: ${issue.status})`,
        }
      }
    } else if (issue.status === "done" || issue.status === "cancelled") {
      return { ok: false, code: "issue_terminal", message: `issue is ${issue.status}` }
    }

    const run = repos.runs.create({ agentId, issueId: issue.id })
    repos.agents.setStatus(agentId, "running")
    // Move issue to in_progress as soon as the agent picks it up. The matching transition
    // to in_review happens in AcpClientPool on successful run completion.
    if (issue.status !== "in_progress") {
      repos.issues.update(issue.id, { status: "in_progress" })
    }
    repos.activity.create({
      companyId,
      actorId: agentId,
      actorType: "agent",
      actorName: agent.name,
      action: "started run on",
      targetType: "issue",
      targetId: issue.id,
      targetName: issue.identifier,
    })

    const mcpServers = repos.mcpServers.list(agentId)

    // Resume the prior ACP session for this (agent, issue) pair if one exists.
    // Anything posted to the issue after that run's endedAt is "the delta" the
    // agent hasn't seen yet — we'll inject it into the new prompt.
    const prior = repos.runs.findResumableSession(agentId, issue.id)
    const sinceMessages = prior
      ? repos.messages
          .listByIssue(issue.id, { since: prior.endedAt })
          .filter((m) => m.authorType === "human")
          .map((m) => ({
            authorId: m.authorId,
            content: m.content,
            createdAt: m.createdAt,
          }))
      : []

    pool
      .startRun({
        runId: run.id,
        agentId,
        issueId: issue.id,
        rolePrompt: agent.rolePrompt,
        issueTitle: issue.title,
        issueDescription: issue.description,
        userPrompt: options.prompt ?? "Please work on this issue.",
        distribution: config.distribution,
        envOverrides: config.envOverrides,
        argsOverrides: [...config.argsOverrides],
        mcpServers: mcpServers.map((m) => ({
          name: m.name,
          command: m.command,
          args: [...m.args],
          env: { ...m.env },
        })),
        companyId,
        priorSessionId: prior?.sessionId ?? null,
        sinceMessages,
        teamSnapshot: buildTeamSnapshot(repos, companyId, agentId),
        dependencyContext: buildDependencyContext(issue),
      })
      .catch((err) => {
        console.error("startRun failed", err)
      })

    return { ok: true, run }
  }

  // ============ ORCHESTRATION WIRING (Milestone 1) ============
  // Give the scheduler a way to launch workers (reusing the auto-run path) and
  // a signal to re-evaluate a board whenever a run settles.
  if (hooks.scheduler) {
    const scheduler = hooks.scheduler
    scheduler.configure((companyId, agentId, issueId) => {
      const result = tryStartRun(companyId, agentId, issueId, { trigger: "auto" })
      return result.ok ? { ok: true, runId: result.run.id } : { ok: false, code: result.code }
    })
    // When a parent's merge gate opens, launch an orchestrator aggregation run
    // (it will post the MergeProposal with an LLM summary via propose_merge). If
    // the parent has no agent assignee, return false → scheduler posts the
    // deterministic compiled summary instead.
    scheduler.configureMergeHandler((companyId, parent) => {
      const orchestrator = parent.assigneeIds.find((id) => id !== BOARD_ASSIGNEE_ID)
      if (!orchestrator) return false
      const result = tryStartRun(companyId, orchestrator, parent.id, {
        prompt: AGGREGATE_PROMPT,
        trigger: "manual",
      })
      return result.ok
    })
    // On retry-exhaustion, hand the failed card to the nearest orchestrator/CEO
    // (an ancestor with an agent assignee) to fix / replan / reassign before any
    // human escalation.
    scheduler.configureRecoveryHandler((companyId, card, error) => {
      let cursor = card.parentId ? repos.issues.get(card.parentId) : null
      let orchestrator: string | null = null
      for (let hops = 0; cursor && hops < 12; hops++) {
        const found = cursor.assigneeIds.find(
          (id) => id !== BOARD_ASSIGNEE_ID && repos.agents.get(id)?.companyId === companyId
        )
        if (found) { orchestrator = found; break }
        cursor = cursor.parentId ? repos.issues.get(cursor.parentId) : null
      }
      if (!orchestrator) return false
      const prompt = `${RECOVER_PROMPT}\n\nFailed sub-task: "${card.title}" (${card.identifier}). Error: ${error ?? "unknown"}.`
      const result = tryStartRun(companyId, orchestrator, card.id, { prompt, trigger: "manual" })
      return result.ok
    })
    // Acceptance gate: when a completed card carries acceptance criteria, an
    // independent reviewer (the nearest ancestor orchestrator — not the worker
    // that did it) checks the output against the criteria and calls
    // submit_verification. Returns the verifier run id, or null to skip.
    scheduler.configureVerificationHandler((companyId, card, criteria) => {
      let cursor = card.parentId ? repos.issues.get(card.parentId) : null
      let reviewer: string | null = null
      for (let hops = 0; cursor && hops < 12; hops++) {
        const found = cursor.assigneeIds.find(
          (id) => id !== BOARD_ASSIGNEE_ID && repos.agents.get(id)?.companyId === companyId
        )
        if (found) { reviewer = found; break }
        cursor = cursor.parentId ? repos.issues.get(cursor.parentId) : null
      }
      if (!reviewer) return null
      const prompt =
        `${VERIFY_PROMPT}\n\nSub-task under review: "${card.title}" (${card.identifier}).\n` +
        `Acceptance criteria: ${criteria}`
      const result = tryStartRun(companyId, reviewer, card.id, { prompt, trigger: "manual" })
      return result.ok ? result.run.id : null
    })
    pool.onSettled((runId) => scheduler.handleSettled(runId))

    // The verifier reports its acceptance-criteria verdict here (via the
    // submit_verification MCP tool). met=true → card advances to done;
    // met=false → card is escalated to the board as an unmet blocker.
    router.post("/api/issues/:issueId/verification", async (ctx) => {
      const issue = repos.issues.resolve(ctx.params.issueId)
      if (!findOwned(ctx, issue, "issue")) return
      const body = await ctx.body()
      const met = body?.met === true
      const reason = typeof body?.reason === "string" ? body.reason : ""
      const ok = scheduler.applyVerification(ctx.companyId, issue!.id, met, reason)
      if (!ok) {
        return sendError(ctx.res, 409, "invalid_state", "verification could not be applied")
      }
      sendJson(ctx.res, 200, { ok: true, issue: repos.issues.get(issue!.id) })
    })
  }

  // ============ COMPANIES (global — switcher / onboarding) ============
  router.get("/api/companies", (ctx) => {
    sendJson(ctx.res, 200, repos.companies.list())
  })

  router.post("/api/companies", async (ctx) => {
    const body = await ctx.body()
    if (!body?.name || typeof body.name !== "string" || body.name.trim().length === 0) {
      return sendError(ctx.res, 400, "validation_failed", "name required")
    }
    const slug = typeof body.slug === "string" ? body.slug.trim() : undefined
    let created
    try {
      created = repos.companies.create({
        name: body.name.trim(),
        slug: slug || null,
        mission: typeof body.mission === "string" ? body.mission : null,
      })
    } catch (err) {
      // SQLite UNIQUE on companies.slug — surface as 409 without a precheck.
      if (err instanceof Error && /UNIQUE.*slug/i.test(err.message)) {
        return sendError(ctx.res, 409, "slug_taken", `slug ${slug} is already in use`)
      }
      throw err
    }
    hooks.onCompaniesChanged?.()
    sendJson(ctx.res, 201, created)

    // Fire-and-forget: seed a default agent configuration so the new company
    // isn't completely empty. We don't block the response on the registry
    // call — the user shouldn't wait for an external HTTP fetch.
    void (async () => {
      try {
        const def = await registry.getAgent("claude-acp")
        if (!def) return
        repos.agentConfigurations.create({
          companyId: created.id,
          name: "Claude (default)",
          registryAgentId: def.id,
          registryVersion: def.version,
          distribution: def.distribution,
          authMethodId: null,
          envOverrides: {},
          argsOverrides: [],
        })
      } catch (err) {
        console.warn("[companies] could not seed default configuration", err)
      }
    })()
  })

  router.get("/api/companies/:slug", (ctx) => {
    const slug = ctx.params.slug
    // Try slug first (uppercase, plan-blessed), then by id for callers that
    // pass the raw companyId.
    const company =
      repos.companies.getBySlug(slug.toUpperCase()) ??
      repos.companies.getBySlug(slug) ??
      repos.companies.get(slug)
    if (!company) return sendError(ctx.res, 404, "not_found", "company not found")
    sendJson(ctx.res, 200, company)
  })

  // ============ COMPANY (active-company singleton) ============
  router.get("/api/company", (ctx) => {
    const company = repos.companies.get(ctx.companyId)
    if (!company) return sendError(ctx.res, 404, "not_found", "company not found")
    sendJson(ctx.res, 200, company)
  })

  router.patch("/api/company", async (ctx) => {
    const body = await ctx.body()
    const company = repos.companies.update(ctx.companyId, body ?? {})
    if (!company) return sendError(ctx.res, 404, "not_found", "company not found")
    sendJson(ctx.res, 200, company)
  })

  // Company default autonomy posture (the safeguards-vs-speed dial).
  router.get("/api/company/settings", (ctx) => {
    sendJson(ctx.res, 200, { autonomyMode: repos.companySettings.getAutonomyMode(ctx.companyId) })
  })

  router.patch("/api/company/settings", async (ctx) => {
    const body = await ctx.body()
    if (!["gated", "auto-merge", "autopilot"].includes(body?.autonomyMode)) {
      return sendError(ctx.res, 400, "validation_failed", "autonomyMode must be gated|auto-merge|autopilot")
    }
    const autonomyMode = repos.companySettings.setAutonomyMode(ctx.companyId, body.autonomyMode)
    sendJson(ctx.res, 200, { autonomyMode })
  })

  // ============ SECRETS (encrypted, company-scoped) ============
  // Values are stored encrypted and NEVER returned or logged. The list endpoint
  // exposes only metadata (key/kind). Used by secure credential cards.
  router.get("/api/secrets", (ctx) => {
    sendJson(ctx.res, 200, repos.secrets.listKeys(ctx.companyId))
  })

  router.post("/api/secrets", async (ctx) => {
    const body = await ctx.body()
    const key = typeof body?.key === "string" ? body.key.trim() : ""
    const value = typeof body?.value === "string" ? body.value : ""
    if (!key || !value) return sendError(ctx.res, 400, "validation_failed", "key and value required")
    const kind = typeof body?.kind === "string" ? body.kind : "secret"
    const note = typeof body?.note === "string" ? body.note : null
    const meta = repos.secrets.set(ctx.companyId, key, value, kind, note)
    // If a human task gave the key, auto-complete it so dependents unblock.
    if (typeof body?.issueId === "string") {
      const issue = repos.issues.resolve(body.issueId)
      if (issue && issue.companyId === ctx.companyId && !repos.issues.isTerminal(issue)) {
        repos.issues.update(issue.id, { status: "done" })
        if (issue.parentId && hooks.scheduler) hooks.scheduler.tick(issue.parentId)
      }
    }
    repos.activity.create({
      companyId: ctx.companyId,
      actorId: BOARD_ASSIGNEE_ID,
      actorType: "human",
      actorName: "Board",
      action: `provided credential '${key}'`,
      targetType: "company",
      targetId: ctx.companyId,
      targetName: key,
    })
    sendJson(ctx.res, 201, meta) // metadata only — never the value
  })

  // ============ AGENT CONFIGURATIONS ============
  router.get("/api/agent-configurations", (ctx) => {
    sendJson(ctx.res, 200, repos.agentConfigurations.list(ctx.companyId))
  })

  router.get("/api/agent-configurations/:configId", (ctx) => {
    const config = findOwned(ctx, repos.agentConfigurations.get(ctx.params.configId), "configuration")
    if (!config) return
    sendJson(ctx.res, 200, config)
  })

  router.post("/api/agent-configurations", async (ctx) => {
    const body = await ctx.body()
    if (!body?.name || !body?.registryAgentId) {
      return sendError(ctx.res, 400, "validation_failed", "name and registryAgentId required")
    }
    const registryAgent = await registry.getAgent(body.registryAgentId)
    if (!registryAgent) {
      return sendError(ctx.res, 400, "validation_failed", `unknown registry agent ${body.registryAgentId}`)
    }
    const created = repos.agentConfigurations.create({
      companyId: ctx.companyId,
      name: body.name,
      registryAgentId: registryAgent.id,
      registryVersion: body.registryVersion ?? registryAgent.version,
      distribution: registryAgent.distribution,
      authMethodId: body.authMethodId ?? null,
      envOverrides: body.envOverrides ?? {},
      argsOverrides: body.argsOverrides ?? [],
    })
    sendJson(ctx.res, 201, created)
  })

  router.patch("/api/agent-configurations/:configId", async (ctx) => {
    const body = await ctx.body()
    if (!findOwned(ctx, repos.agentConfigurations.get(ctx.params.configId), "configuration")) return
    const updated = repos.agentConfigurations.update(ctx.params.configId, body ?? {})
    if (!updated) return sendError(ctx.res, 404, "not_found", "configuration not found")
    sendJson(ctx.res, 200, updated)
  })

  router.delete("/api/agent-configurations/:configId", (ctx) => {
    if (!findOwned(ctx, repos.agentConfigurations.get(ctx.params.configId), "configuration")) return
    repos.agentConfigurations.delete(ctx.params.configId)
    sendJson(ctx.res, 200, { ok: true })
  })

  // ============ AGENTS (employees) ============
  router.get("/api/agents", (ctx) => {
    sendJson(ctx.res, 200, repos.agents.list(ctx.companyId))
  })

  router.get("/api/agents/:agentId", (ctx) => {
    const agent = findOwned(ctx, repos.agents.get(ctx.params.agentId), "agent")
    if (!agent) return
    sendJson(ctx.res, 200, agent)
  })

  router.post("/api/agents", async (ctx) => {
    const body = await ctx.body()
    if (!body?.name || !body?.role) {
      return sendError(ctx.res, 400, "validation_failed", "name and role required")
    }
    try {
      if (body.agentConfigurationId) {
        requireSameCompany(
          repos.agentConfigurations.get(body.agentConfigurationId),
          ctx.companyId,
          `agent configuration ${body.agentConfigurationId}`
        )
      }
      if (body.reportsTo) {
        requireSameCompany(
          repos.agents.get(body.reportsTo),
          ctx.companyId,
          `manager agent ${body.reportsTo}`
        )
      }
      const created = repos.agents.create({
        companyId: ctx.companyId,
        name: body.name,
        role: body.role,
        rolePrompt: body.rolePrompt ?? "",
        agentConfigurationId: body.agentConfigurationId ?? null,
        avatarLetter: body.avatarLetter,
        reportsTo: body.reportsTo ?? null,
      })
      sendJson(ctx.res, 201, created)
    } catch (err) {
      if (!handleHttpError(ctx, err)) throw err
    }
  })

  router.patch("/api/agents/:agentId", async (ctx) => {
    const body = await ctx.body()
    if (!findOwned(ctx, repos.agents.get(ctx.params.agentId), "agent")) return
    try {
      if (body?.agentConfigurationId) {
        requireSameCompany(
          repos.agentConfigurations.get(body.agentConfigurationId),
          ctx.companyId,
          `agent configuration ${body.agentConfigurationId}`
        )
      }
      if (body?.reportsTo) {
        requireSameCompany(
          repos.agents.get(body.reportsTo),
          ctx.companyId,
          `manager agent ${body.reportsTo}`
        )
      }
      const updated = repos.agents.update(ctx.params.agentId, body ?? {})
      if (!updated) return sendError(ctx.res, 404, "not_found", "agent not found")
      sendJson(ctx.res, 200, updated)
    } catch (err) {
      if (!handleHttpError(ctx, err)) throw err
    }
  })

  router.delete("/api/agents/:agentId", (ctx) => {
    if (!findOwned(ctx, repos.agents.get(ctx.params.agentId), "agent")) return
    repos.agents.delete(ctx.params.agentId)
    sendJson(ctx.res, 200, { ok: true })
  })

  router.post("/api/agents/:agentId/pause", (ctx) => {
    if (!findOwned(ctx, repos.agents.get(ctx.params.agentId), "agent")) return
    const agent = repos.agents.setStatus(ctx.params.agentId, "paused")
    sendJson(ctx.res, 200, agent)
  })

  router.post("/api/agents/:agentId/resume", (ctx) => {
    if (!findOwned(ctx, repos.agents.get(ctx.params.agentId), "agent")) return
    const agent = repos.agents.setStatus(ctx.params.agentId, "idle")
    sendJson(ctx.res, 200, agent)
  })

  // ============ MCP SERVERS ============
  router.get("/api/agents/:agentId/mcp-servers", (ctx) => {
    if (!findOwned(ctx, repos.agents.get(ctx.params.agentId), "agent")) return
    sendJson(ctx.res, 200, repos.mcpServers.list(ctx.params.agentId))
  })

  router.post("/api/agents/:agentId/mcp-servers", async (ctx) => {
    const body = await ctx.body()
    if (!body?.name || !body?.command) {
      return sendError(ctx.res, 400, "validation_failed", "name and command required")
    }
    if (!findOwned(ctx, repos.agents.get(ctx.params.agentId), "agent")) return
    const created = repos.mcpServers.create({
      agentId: ctx.params.agentId,
      name: body.name,
      command: body.command,
      args: body.args ?? [],
      env: body.env ?? {},
    })
    sendJson(ctx.res, 201, created)
  })

  router.delete("/api/agents/:agentId/mcp-servers/:mcpId", (ctx) => {
    if (!findOwned(ctx, repos.agents.get(ctx.params.agentId), "agent")) return
    const ok = repos.mcpServers.delete(ctx.params.mcpId)
    if (!ok) return sendError(ctx.res, 404, "not_found", "mcp server not found")
    sendJson(ctx.res, 200, { ok: true })
  })

  // ============ ISSUES ============
  const resolveAssigneeName = (id: string): string => {
    if (id === BOARD_ASSIGNEE_ID) return "Board"
    return repos.agents.get(id)?.name ?? id
  }

  /**
   * Validate that every non-Board assignee belongs to the active company.
   * Skips Board (the human sentinel) and unknown ids (treated as no-op so the
   * not_found case bubbles up through the repo if relevant).
   */
  const validateAssigneeIds = (
    companyId: string,
    assigneeIds: ReadonlyArray<string> | undefined
  ): void => {
    if (!assigneeIds) return
    for (const id of assigneeIds) {
      if (id === BOARD_ASSIGNEE_ID) continue
      requireSameCompany(repos.agents.get(id), companyId, `assignee ${id}`)
    }
  }

  /**
   * Diff two issue versions and emit activity entries for each meaningful change.
   * All inserts happen in one transaction via `activity.createMany`. Description
   * edits are intentionally not logged (too noisy).
   */
  const emitIssueChangeActivity = (companyId: string, before: Issue, after: Issue): void => {
    const actions: string[] = []
    if (before.status !== after.status) {
      actions.push(`changed status: ${before.status} → ${after.status}`)
    }
    if (before.priority !== after.priority) {
      actions.push(`changed priority: ${before.priority} → ${after.priority}`)
    }
    if (before.rank !== after.rank && before.status === after.status) {
      actions.push("moved in queue")
    }
    if (before.title !== after.title) actions.push("renamed issue")
    if (before.projectId !== after.projectId) {
      actions.push(
        after.projectId ? `moved to project ${after.projectId}` : "removed from project"
      )
    }
    if (before.parentId !== after.parentId) {
      actions.push(after.parentId ? "linked parent issue" : "unlinked parent issue")
    }
    if (before.estimate !== after.estimate) {
      actions.push(after.estimate == null ? "cleared estimate" : `set estimate to ${after.estimate}`)
    }
    if (before.dueDate !== after.dueDate) {
      actions.push(after.dueDate ? `set due date to ${after.dueDate}` : "cleared due date")
    }
    if (before.archivedAt !== after.archivedAt) {
      actions.push(after.archivedAt ? "archived issue" : "unarchived issue")
    }

    const beforeAssignees = new Set(before.assigneeIds)
    const afterAssignees = new Set(after.assigneeIds)
    for (const id of afterAssignees) {
      if (!beforeAssignees.has(id)) actions.push(`assigned ${resolveAssigneeName(id)}`)
    }
    for (const id of beforeAssignees) {
      if (!afterAssignees.has(id)) actions.push(`unassigned ${resolveAssigneeName(id)}`)
    }

    const beforeLabels = new Set(before.labels)
    const afterLabels = new Set(after.labels)
    for (const l of afterLabels) {
      if (!beforeLabels.has(l)) actions.push(`added label "${l}"`)
    }
    for (const l of beforeLabels) {
      if (!afterLabels.has(l)) actions.push(`removed label "${l}"`)
    }

    if (actions.length === 0) return
    repos.activity.createMany(
      actions.map((action) => ({
        companyId,
        actorId: BOARD_ASSIGNEE_ID,
        actorType: "human",
        actorName: "Board",
        action,
        targetType: "issue",
        targetId: after.id,
        targetName: after.identifier,
      }))
    )
  }

  router.get("/api/issues/labels", (ctx) => {
    sendJson(ctx.res, 200, repos.issues.listLabels(ctx.companyId))
  })

  router.get("/api/issues", (ctx) => {
    const filter: IssueListFilter = {}
    const status = ctx.query.getAll("status")
    if (status.length > 0) filter.status = status as ReadonlyArray<IssueStatus>
    const priority = ctx.query.getAll("priority")
    if (priority.length > 0) filter.priority = priority as ReadonlyArray<Priority>
    const assigneeId = ctx.query.get("assigneeId")
    if (assigneeId) filter.assigneeId = assigneeId
    const projectId = ctx.query.get("projectId")
    if (projectId === "none") filter.projectId = null
    else if (projectId) filter.projectId = projectId
    const parentId = ctx.query.get("parentId")
    if (parentId === "none") filter.parentId = null
    else if (parentId) filter.parentId = parentId
    const label = ctx.query.get("label")
    if (label) filter.label = label
    const search = ctx.query.get("search")
    if (search) filter.search = search
    const sort = ctx.query.get("sort")
    if (
      sort === "rank" ||
      sort === "created" ||
      sort === "updated" ||
      sort === "priority" ||
      sort === "identifier" ||
      sort === "dueDate"
    ) {
      filter.sort = sort
    }
    const dir = ctx.query.get("dir")
    if (dir === "asc" || dir === "desc") filter.dir = dir
    const archived = ctx.query.get("archived")
    if (archived === "exclude" || archived === "include" || archived === "only") {
      filter.archived = archived
    }
    if (ctx.query.get("blocked") === "true") filter.blocked = true
    if (ctx.query.get("running") === "true") filter.running = true
    const due = ctx.query.get("due")
    if (due === "overdue" || due === "soon" || due === "none") filter.due = due
    sendJson(ctx.res, 200, repos.issues.list(ctx.companyId, filter))
  })

  /** Resolve a request path's `:issueId` against both id and short identifier. */
  const resolveIssue = (idOrIdentifier: string) =>
    repos.issues.get(idOrIdentifier) ?? repos.issues.getByIdentifier(idOrIdentifier)

  router.get("/api/issues/:issueId", (ctx) => {
    const issue = findOwned(ctx, resolveIssue(ctx.params.issueId), "issue")
    if (!issue) return
    sendJson(ctx.res, 200, issue)
  })

  /**
   * Fire auto-runs for any assignee in `agentIds` that's an Agent (not Board).
   * Skips Board, missing agents, and any agent that doesn't pass the eligibility
   * gate (busy / paused / wrong status / etc.) with a console log.
   */
  const fanOutAutoRun = (
    companyId: string,
    agentIds: ReadonlyArray<string>,
    issueId: string,
    issueIdentifier: string
  ): void => {
    for (const id of agentIds) {
      if (id === BOARD_ASSIGNEE_ID) continue
      const result = tryStartRun(companyId, id, issueId, { trigger: "auto" })
      if (!result.ok) {
        console.log(`[auto-run] skipped for ${issueIdentifier} → ${id}: ${result.code}`)
      }
    }
  }

  router.post("/api/issues", async (ctx) => {
    const body = await ctx.body()
    const decoded = decodeBody(IssueCreateBody, body ?? {})
    if (!decoded.ok) {
      return sendError(ctx.res, 400, "validation_failed", decoded.message)
    }
    const input = decoded.value
    try {
      if (input.parentId) {
        requireSameCompany(
          repos.issues.get(input.parentId) ?? repos.issues.getByIdentifier(input.parentId),
          ctx.companyId,
          `parent issue ${input.parentId}`
        )
      }
      if (input.projectId) {
        requireSameCompany(
          repos.projects.get(input.projectId),
          ctx.companyId,
          `project ${input.projectId}`
        )
      }
      validateAssigneeIds(ctx.companyId, input.assigneeIds)
      const created = repos.issues.create({
        companyId: ctx.companyId,
        title: input.title,
        description: input.description,
        status: input.status,
        priority: input.priority,
        assigneeIds: input.assigneeIds,
        projectId: input.projectId ?? null,
        parentId: input.parentId ?? null,
        labels: input.labels ? [...input.labels] : undefined,
        estimate: input.estimate,
        dueDate: input.dueDate,
      })
      repos.activity.create({
        companyId: ctx.companyId,
        actorId: BOARD_ASSIGNEE_ID,
        actorType: "human",
        actorName: "Board",
        action: "created issue",
        targetType: "issue",
        targetId: created.id,
        targetName: created.identifier,
      })
      fanOutAutoRun(ctx.companyId, created.assigneeIds, created.id, created.identifier)
      sendJson(ctx.res, 201, created)
    } catch (err) {
      if (!handleHttpError(ctx, err)) throw err
    }
  })

  router.post("/api/issues/reorder", async (ctx) => {
    const body = await ctx.body()
    const decoded = decodeBody(IssueReorderBody, body ?? {})
    if (!decoded.ok) {
      return sendError(ctx.res, 400, "validation_failed", decoded.message)
    }
    const input = decoded.value
    const before = new Map(
      input.orderedIssueIds
        .map((id) => repos.issues.resolve(id))
        .filter((i): i is Issue => Boolean(i) && i!.companyId === ctx.companyId)
        .map((i) => [i.id, i])
    )
    const updated = repos.issues.reorder(input.status, input.orderedIssueIds)
    for (const issue of updated) {
      const previous = before.get(issue.id)
      if (previous) emitIssueChangeActivity(ctx.companyId, previous, issue)
    }
    sendJson(ctx.res, 200, { issues: updated })
  })

  router.patch("/api/issues/bulk", async (ctx) => {
    const body = await ctx.body()
    const decoded = decodeBody(IssueBulkUpdateBody, body ?? {})
    if (!decoded.ok) {
      return sendError(ctx.res, 400, "validation_failed", decoded.message)
    }
    const input = decoded.value
    try {
      if (input.patch?.projectId) {
        requireSameCompany(
          repos.projects.get(input.patch.projectId),
          ctx.companyId,
          `project ${input.patch.projectId}`
        )
      }
      if (input.patch?.parentId) {
        requireSameCompany(
          repos.issues.get(input.patch.parentId) ??
            repos.issues.getByIdentifier(input.patch.parentId),
          ctx.companyId,
          `parent issue ${input.patch.parentId}`
        )
      }
      validateAssigneeIds(ctx.companyId, input.patch?.assigneeIds)
      validateAssigneeIds(ctx.companyId, input.addAssigneeIds)

      const before = new Map(
        input.issueIds
          .map((id) => repos.issues.resolve(id))
          .filter((i): i is Issue => Boolean(i) && i!.companyId === ctx.companyId)
          .map((i) => [i.id, i])
      )
      const bulkPatch = input.patch
        ? {
            ...input.patch,
            assigneeIds: input.patch.assigneeIds ? [...input.patch.assigneeIds] : undefined,
            labels: input.patch.labels ? [...input.patch.labels] : undefined,
          }
        : undefined
      const updated = repos.issues.bulkUpdate(input.issueIds, {
        patch: bulkPatch,
        addAssigneeIds: input.addAssigneeIds,
        removeAssigneeIds: input.removeAssigneeIds,
        addLabels: input.addLabels,
        removeLabels: input.removeLabels,
        archive: input.archive,
      })
      for (const issue of updated) {
        const previous = before.get(issue.id)
        if (!previous) continue
        emitIssueChangeActivity(ctx.companyId, previous, issue)
        const oldAssignees = new Set(previous.assigneeIds)
        const newAssignees = issue.assigneeIds.filter((id) => !oldAssignees.has(id))
        fanOutAutoRun(ctx.companyId, newAssignees, issue.id, issue.identifier)
      }
      sendJson(ctx.res, 200, { issues: updated })
    } catch (err) {
      if (!handleHttpError(ctx, err)) throw err
    }
  })

  router.post("/api/issues/bulk-delete", async (ctx) => {
    const body = await ctx.body()
    const decoded = decodeBody(IssueBulkDeleteBody, body ?? {})
    if (!decoded.ok) {
      return sendError(ctx.res, 400, "validation_failed", decoded.message)
    }
    let deleted = 0
    for (const id of decoded.value.issueIds) {
      const issue = repos.issues.resolve(id)
      if (!issue) continue
      if (issue.companyId !== ctx.companyId) continue
      if (repos.issues.delete(issue.id)) {
        deleted += 1
        repos.activity.create({
          companyId: ctx.companyId,
          actorId: BOARD_ASSIGNEE_ID,
          actorType: "human",
          actorName: "Board",
          action: "deleted issue",
          targetType: "issue",
          targetId: issue.id,
          targetName: issue.identifier,
        })
      }
    }
    sendJson(ctx.res, 200, { ok: true, deleted })
  })

  router.patch("/api/issues/:issueId", async (ctx) => {
    const body = await ctx.body()
    const decoded = decodeBody(IssueUpdateBody, body ?? {})
    if (!decoded.ok) {
      return sendError(ctx.res, 400, "validation_failed", decoded.message)
    }
    const issue = findOwned(ctx, resolveIssue(ctx.params.issueId), "issue")
    if (!issue) return
    const patch = decoded.value
    try {
      if (patch.parentId) {
        requireSameCompany(
          repos.issues.get(patch.parentId) ?? repos.issues.getByIdentifier(patch.parentId),
          ctx.companyId,
          `parent issue ${patch.parentId}`
        )
      }
      if (patch.projectId) {
        requireSameCompany(
          repos.projects.get(patch.projectId),
          ctx.companyId,
          `project ${patch.projectId}`
        )
      }
      validateAssigneeIds(ctx.companyId, patch.assigneeIds)

      const before = new Set(issue.assigneeIds)
      // Only forward keys that are actually present in the patch — Effect
      // Schema's optional() leaves missing fields as undefined, and passing
      // `undefined` through to the repo would overwrite NOT NULL columns.
      const repoPatch: Parameters<typeof repos.issues.update>[1] = {}
      if (patch.title !== undefined) repoPatch.title = patch.title
      if (patch.description !== undefined) repoPatch.description = patch.description
      if (patch.status !== undefined) repoPatch.status = patch.status
      if (patch.priority !== undefined) repoPatch.priority = patch.priority
      if (patch.assigneeIds !== undefined) repoPatch.assigneeIds = patch.assigneeIds
      if (patch.projectId !== undefined) repoPatch.projectId = patch.projectId
      if (patch.parentId !== undefined) repoPatch.parentId = patch.parentId
      if (patch.labels !== undefined) repoPatch.labels = [...patch.labels]
      if (patch.estimate !== undefined) repoPatch.estimate = patch.estimate
      if (patch.dueDate !== undefined) repoPatch.dueDate = patch.dueDate
      if (patch.archivedAt !== undefined) repoPatch.archivedAt = patch.archivedAt
      const updated = repos.issues.update(issue.id, repoPatch)
      if (updated) {
        emitIssueChangeActivity(ctx.companyId, issue, updated)
        // Auto-run for newly added assignees only — re-saving the same set
        // shouldn't trigger duplicate runs, and changes to title/labels/etc.
        // should be inert.
        const newAssignees = updated.assigneeIds.filter((id) => !before.has(id))
        fanOutAutoRun(ctx.companyId, newAssignees, updated.id, updated.identifier)
      }
      sendJson(ctx.res, 200, updated)
    } catch (err) {
      if (!handleHttpError(ctx, err)) throw err
    }
  })

  router.delete("/api/issues/:issueId", (ctx) => {
    const issue = findOwned(ctx, resolveIssue(ctx.params.issueId), "issue")
    if (!issue) return
    repos.issues.delete(issue.id)
    repos.activity.create({
      companyId: ctx.companyId,
      actorId: BOARD_ASSIGNEE_ID,
      actorType: "human",
      actorName: "Board",
      action: "deleted issue",
      targetType: "issue",
      targetId: issue.id,
      targetName: issue.identifier,
    })
    sendJson(ctx.res, 200, { ok: true })
  })

  router.post("/api/issues/:issueId/duplicate", async (ctx) => {
    const body = await ctx.body()
    const decoded = decodeBody(IssueDuplicateBody, body ?? {})
    if (!decoded.ok) {
      return sendError(ctx.res, 400, "validation_failed", decoded.message)
    }
    const issue = findOwned(ctx, repos.issues.resolve(ctx.params.issueId), "issue")
    if (!issue) return
    const created = repos.issues.duplicate(issue.id, decoded.value.title)
    if (!created) return sendError(ctx.res, 404, "not_found", "issue not found")
    repos.activity.create({
      companyId: ctx.companyId,
      actorId: BOARD_ASSIGNEE_ID,
      actorType: "human",
      actorName: "Board",
      action: `duplicated ${issue.identifier}`,
      targetType: "issue",
      targetId: created.id,
      targetName: created.identifier,
    })
    sendJson(ctx.res, 201, created)
  })

  router.get("/api/issues/:issueId/relations", (ctx) => {
    const issue = findOwned(ctx, repos.issues.resolve(ctx.params.issueId), "issue")
    if (!issue) return
    sendJson(ctx.res, 200, repos.issueRelations.listResolved(issue.id))
  })

  router.post("/api/issues/:issueId/relations", async (ctx) => {
    const body = await ctx.body()
    const decoded = decodeBody(IssueRelationCreateBody, body ?? {})
    if (!decoded.ok) {
      return sendError(ctx.res, 400, "validation_failed", decoded.message)
    }
    const issue = findOwned(ctx, repos.issues.resolve(ctx.params.issueId), "issue")
    if (!issue) return
    const other = findOwned(ctx, repos.issues.resolve(decoded.value.issueId), "related issue")
    if (!other) return
    const result = repos.issueRelations.create(
      ctx.companyId,
      issue.id,
      other.id,
      decoded.value.type
    )
    if (!result.ok) return sendError(ctx.res, 400, result.code, result.message)
    repos.activity.create({
      companyId: ctx.companyId,
      actorId: BOARD_ASSIGNEE_ID,
      actorType: "human",
      actorName: "Board",
      action: `added relation ${decoded.value.type} ${other.identifier}`,
      targetType: "issue",
      targetId: issue.id,
      targetName: issue.identifier,
    })
    sendJson(ctx.res, 201, result.relation)
  })

  router.delete("/api/issues/:issueId/relations/:relationId", (ctx) => {
    const issue = findOwned(ctx, repos.issues.resolve(ctx.params.issueId), "issue")
    if (!issue) return
    const ok = repos.issueRelations.deleteForIssue(issue.id, ctx.params.relationId)
    if (!ok) return sendError(ctx.res, 404, "not_found", "relation not found")
    repos.activity.create({
      companyId: ctx.companyId,
      actorId: BOARD_ASSIGNEE_ID,
      actorType: "human",
      actorName: "Board",
      action: "removed relation",
      targetType: "issue",
      targetId: issue.id,
      targetName: issue.identifier,
    })
    sendJson(ctx.res, 200, { ok: true })
  })

  router.get("/api/issues/:issueId/messages", (ctx) => {
    const issue = findOwned(ctx, resolveIssue(ctx.params.issueId), "issue")
    if (!issue) return
    sendJson(ctx.res, 200, repos.messages.listByIssue(issue.id))
  })

  router.post("/api/issues/:issueId/messages", async (ctx) => {
    const body = await ctx.body()
    const issue = findOwned(ctx, resolveIssue(ctx.params.issueId), "issue")
    if (!issue) return
    if (!body?.content || !body?.authorId || !body?.authorType) {
      return sendError(ctx.res, 400, "validation_failed", "content, authorId, authorType required")
    }
    const created = repos.messages.create({
      issueId: issue.id,
      authorId: body.authorId,
      authorType: body.authorType,
      content: body.content,
    })

    // Routing: if the comment is addressed to an Agent (not Board), make sure
    // they're on the assignee list and ask them to engage with the new message.
    // Comments to Board are recorded only — no run fires.
    const target: string | undefined = body.targetAssigneeId
    if (target && target !== BOARD_ASSIGNEE_ID) {
      const targetAgent = repos.agents.get(target)
      if (!targetAgent || targetAgent.companyId !== ctx.companyId) {
        console.log(
          `[comment-run] skipped for ${issue.identifier} → ${target}: cross_company_reference`
        )
      } else {
        repos.issues.addAssignee(issue.id, target)
        const result = tryStartRun(ctx.companyId, target, issue.id, { trigger: "manual" })
        if (!result.ok) {
          console.log(
            `[comment-run] skipped for ${issue.identifier} → ${target}: ${result.code}`
          )
        }
      }
    }

    sendJson(ctx.res, 201, created)
  })

  // ============ PROJECTS ============
  router.get("/api/projects", (ctx) => {
    sendJson(ctx.res, 200, repos.projects.list(ctx.companyId))
  })

  router.get("/api/projects/:projectId", (ctx) => {
    const found =
      repos.projects.get(ctx.params.projectId) ??
      repos.projects.getBySlug(ctx.companyId, ctx.params.projectId)
    const proj = findOwned(ctx, found, "project")
    if (!proj) return
    sendJson(ctx.res, 200, proj)
  })

  router.post("/api/projects", async (ctx) => {
    const body = await ctx.body()
    if (!body?.name || !body?.slug) {
      return sendError(ctx.res, 400, "validation_failed", "name and slug required")
    }
    const created = repos.projects.create({ companyId: ctx.companyId, ...body })
    sendJson(ctx.res, 201, created)
  })

  // ============ GOALS ============
  router.get("/api/goals", (ctx) => {
    sendJson(ctx.res, 200, repos.goals.list(ctx.companyId))
  })

  router.get("/api/goals/:goalId", (ctx) => {
    const goal = findOwned(ctx, repos.goals.get(ctx.params.goalId), "goal")
    if (!goal) return
    sendJson(ctx.res, 200, goal)
  })

  router.post("/api/goals", async (ctx) => {
    const body = await ctx.body()
    if (!body?.title) return sendError(ctx.res, 400, "validation_failed", "title required")
    const created = repos.goals.create({ companyId: ctx.companyId, ...body })
    sendJson(ctx.res, 201, created)
  })

  // ============ HIRE PROPOSALS ============
  router.get("/api/hire-proposals", (ctx) => {
    const status = ctx.query.get("status") as
      | "pending"
      | "approved"
      | "rejected"
      | null
    sendJson(
      ctx.res,
      200,
      repos.hireProposals.list(ctx.companyId, { status: status ?? undefined })
    )
  })

  router.get("/api/hire-proposals/:proposalId", (ctx) => {
    const proposal = findOwned(ctx, repos.hireProposals.get(ctx.params.proposalId), "proposal")
    if (!proposal) return
    sendJson(ctx.res, 200, proposal)
  })

  router.post("/api/hire-proposals", async (ctx) => {
    const body = await ctx.body()
    if (!body?.name || !body?.role) {
      return sendError(ctx.res, 400, "validation_failed", "name and role required")
    }
    try {
      if (body.agentConfigurationId) {
        const config = repos.agentConfigurations.get(body.agentConfigurationId)
        if (!config) {
          return sendError(
            ctx.res,
            400,
            "validation_failed",
            `agent configuration ${body.agentConfigurationId} not found`
          )
        }
        requireSameCompany(config, ctx.companyId, `agent configuration ${body.agentConfigurationId}`)
      }
      if (body.reportsTo) {
        requireSameCompany(
          repos.agents.get(body.reportsTo),
          ctx.companyId,
          `manager agent ${body.reportsTo}`
        )
      }
      const proposer = body.proposedByAgentId
        ? repos.agents.get(body.proposedByAgentId)
        : null
      if (proposer) {
        requireSameCompany(proposer, ctx.companyId, `proposer agent ${body.proposedByAgentId}`)
      }
      const created = repos.hireProposals.create({
        companyId: ctx.companyId,
        proposedByAgentId: proposer?.id ?? null,
        name: body.name,
        role: body.role,
        rolePrompt: body.rolePrompt ?? "",
        agentConfigurationId: body.agentConfigurationId ?? null,
        reportsTo: body.reportsTo ?? null,
        rationale: body.rationale ?? null,
      })
      if (proposer) {
        repos.activity.create({
          companyId: ctx.companyId,
          actorId: proposer.id,
          actorType: "agent",
          actorName: proposer.name,
          action: `proposed hiring ${created.name}`,
          targetType: "hire_proposal",
          targetId: created.id,
          targetName: created.name,
        })
      }
      sendJson(ctx.res, 201, created)
    } catch (err) {
      if (!handleHttpError(ctx, err)) throw err
    }
  })

  router.post("/api/hire-proposals/:proposalId/approve", async (ctx) => {
    const proposal = findOwned(ctx, repos.hireProposals.get(ctx.params.proposalId), "proposal")
    if (!proposal) return
    if (proposal.status !== "pending") {
      return sendError(
        ctx.res,
        400,
        "invalid_state",
        `proposal is already ${proposal.status}`
      )
    }
    const newAgent = repos.agents.create({
      companyId: ctx.companyId,
      name: proposal.name,
      role: proposal.role,
      rolePrompt: proposal.rolePrompt,
      agentConfigurationId: proposal.agentConfigurationId,
      reportsTo: proposal.reportsTo,
    })
    const updated = repos.hireProposals.setStatus(proposal.id, "approved", BOARD_ASSIGNEE_ID)
    repos.activity.create({
      companyId: ctx.companyId,
      actorId: BOARD_ASSIGNEE_ID,
      actorType: "human",
      actorName: "Board",
      action: `hired ${newAgent.name}`,
      targetType: "agent",
      targetId: newAgent.id,
      targetName: newAgent.name,
    })
    sendJson(ctx.res, 200, { proposal: updated, agent: newAgent })
  })

  router.post("/api/hire-proposals/:proposalId/reject", (ctx) => {
    const proposal = findOwned(ctx, repos.hireProposals.get(ctx.params.proposalId), "proposal")
    if (!proposal) return
    if (proposal.status !== "pending") {
      return sendError(
        ctx.res,
        400,
        "invalid_state",
        `proposal is already ${proposal.status}`
      )
    }
    const updated = repos.hireProposals.setStatus(proposal.id, "rejected", BOARD_ASSIGNEE_ID)
    repos.activity.create({
      companyId: ctx.companyId,
      actorId: BOARD_ASSIGNEE_ID,
      actorType: "human",
      actorName: "Board",
      action: `rejected hire proposal for ${proposal.name}`,
      targetType: "hire_proposal",
      targetId: proposal.id,
      targetName: proposal.name,
    })
    sendJson(ctx.res, 200, updated)
  })

  // ============ PLAN PROPOSALS (autonomous decomposition) ============
  // Validate the structural integrity of a proposed plan: at least one node,
  // every node titled, every edge in-range and not a self-loop.
  const validatePlanShape = (
    nodes: unknown,
    edges: unknown
  ): { ok: true; nodes: any[]; edges: any[] } | { ok: false; message: string } => {
    if (!Array.isArray(nodes) || nodes.length === 0) {
      return { ok: false, message: "nodes must be a non-empty array" }
    }
    if (nodes.length > 25) {
      return { ok: false, message: "plan exceeds the 25-node ceiling" }
    }
    for (const n of nodes) {
      if (!n || typeof n.title !== "string" || n.title.trim().length === 0) {
        return { ok: false, message: "every node needs a non-empty title" }
      }
    }
    const edgeList = Array.isArray(edges) ? edges : []
    for (const e of edgeList) {
      const from = e?.fromIndex
      const to = e?.toIndex
      if (
        !Number.isInteger(from) ||
        !Number.isInteger(to) ||
        from < 0 ||
        to < 0 ||
        from >= nodes.length ||
        to >= nodes.length
      ) {
        return { ok: false, message: `edge index out of range: ${JSON.stringify(e)}` }
      }
      if (from === to) return { ok: false, message: "an edge cannot block itself" }
    }
    return { ok: true, nodes, edges: edgeList }
  }

  // Fan a pending plan out into child issues + blocks edges and kick off
  // execution. Shared by the manual approve route and autopilot auto-approval.
  // Fans out through the repos directly (NOT the HTTP create path) so the
  // create-time auto-run never fires — the Scheduler is the sole authority on
  // which card runs when, gated by the blocks edges.
  const applyPlanApproval = (
    companyId: string,
    proposal: NonNullable<ReturnType<typeof repos.planProposals.get>>,
    decidedBy: string,
    auto: boolean
  ): { ok: true; value: unknown } | { ok: false; message: string } => {
    const root = repos.issues.get(proposal.rootIssueId)
    if (!root) return { ok: false, message: "root issue no longer exists" }

    const createdIssues = proposal.nodes.map((node) => {
      const sid = node.suggestedAssigneeId
      // A node can be assigned to a teammate agent, or to the human board —
      // "human-board" makes it a task the human works (e.g. provide a credential
      // or a decision); the scheduler won't auto-run it and dependents wait.
      const assignee =
        sid === BOARD_ASSIGNEE_ID
          ? [BOARD_ASSIGNEE_ID]
          : sid && repos.agents.get(sid)?.companyId === companyId
          ? [sid]
          : []
      const description = node.acceptanceCriteria
        ? `${node.description ?? ""}\n\nAcceptance criteria: ${node.acceptanceCriteria}`.trim()
        : node.description ?? ""
      return repos.issues.create({
        companyId,
        title: node.title,
        description,
        status: "todo",
        parentId: root.id,
        assigneeIds: assignee,
      })
    })
    for (const edge of proposal.edges) {
      repos.issueRelations.create(
        companyId,
        createdIssues[edge.fromIndex].id,
        createdIssues[edge.toIndex].id,
        "blocks"
      )
    }
    if (root.status !== "in_progress" && !repos.issues.isTerminal(root)) {
      repos.issues.update(root.id, { status: "in_progress" })
    }
    const updated = repos.planProposals.setStatus(proposal.id, "approved", decidedBy)
    repos.activity.create({
      companyId,
      actorId: decidedBy,
      actorType: auto ? "system" : "human",
      actorName: auto ? "Autopilot" : "Board",
      action: `${auto ? "auto-approved" : "approved"} a ${proposal.nodes.length}-step plan for`,
      targetType: "issue",
      targetId: root.id,
      targetName: root.identifier,
    })
    const orchestration = hooks.scheduler?.start(companyId, root.id) ?? null
    return { ok: true, value: { proposal: updated, issues: createdIssues, orchestration, auto } }
  }

  router.get("/api/plan-proposals", (ctx) => {
    const status = ctx.query.get("status") as "pending" | "approved" | "rejected" | null
    const rootIssueId = ctx.query.get("rootIssueId") ?? undefined
    sendJson(
      ctx.res,
      200,
      repos.planProposals.list(ctx.companyId, { status: status ?? undefined, rootIssueId })
    )
  })

  router.get("/api/plan-proposals/:proposalId", (ctx) => {
    const proposal = findOwned(ctx, repos.planProposals.get(ctx.params.proposalId), "proposal")
    if (!proposal) return
    sendJson(ctx.res, 200, proposal)
  })

  router.post("/api/plan-proposals", async (ctx) => {
    const body = await ctx.body()
    const rootRef = body?.rootIssueId
    if (!rootRef || typeof rootRef !== "string") {
      return sendError(ctx.res, 400, "validation_failed", "rootIssueId required")
    }
    try {
      const root = requireOwned(repos.issues.resolve(rootRef), ctx.companyId, "root issue")
      const shape = validatePlanShape(body?.nodes, body?.edges)
      if (!shape.ok) return sendError(ctx.res, 400, "validation_failed", shape.message)

      const proposer = body.proposedByAgentId ? repos.agents.get(body.proposedByAgentId) : null
      if (proposer) requireSameCompany(proposer, ctx.companyId, `proposer agent ${body.proposedByAgentId}`)

      const created = repos.planProposals.create({
        companyId: ctx.companyId,
        rootIssueId: root.id,
        proposedByAgentId: proposer?.id ?? null,
        nodes: shape.nodes.map((n: any) => ({
          title: String(n.title),
          description: typeof n.description === "string" ? n.description : undefined,
          suggestedAssigneeId:
            typeof n.suggestedAssigneeId === "string" ? n.suggestedAssigneeId : null,
          acceptanceCriteria:
            typeof n.acceptanceCriteria === "string" ? n.acceptanceCriteria : undefined,
        })),
        edges: shape.edges.map((e: any) => ({ fromIndex: e.fromIndex, toIndex: e.toIndex })),
        requiredFromUser: Array.isArray(body?.requiredFromUser)
          ? body.requiredFromUser.filter((s: unknown) => typeof s === "string")
          : [],
        deliverables: Array.isArray(body?.deliverables)
          ? body.deliverables.filter((s: unknown) => typeof s === "string")
          : [],
        rationale: typeof body.rationale === "string" ? body.rationale : null,
      })
      if (proposer) {
        repos.activity.create({
          companyId: ctx.companyId,
          actorId: proposer.id,
          actorType: "agent",
          actorName: proposer.name,
          action: `proposed a ${created.nodes.length}-step plan for`,
          targetType: "issue",
          targetId: root.id,
          targetName: root.identifier,
        })
      }
      // Autopilot: skip the human plan gate — auto-approve and start immediately.
      // Opt in per-issue (label) or via the company default autonomy mode — BUT
      // never skip the gate when the agent says it needs something from the
      // human; those inputs must be collected first.
      const needsHuman =
        created.requiredFromUser.length > 0 ||
        created.nodes.some((n) => n.suggestedAssigneeId === BOARD_ASSIGNEE_ID)
      const autopilot =
        (root.labels.includes(AUTOPILOT_LABEL) ||
          repos.companySettings.getAutonomyMode(ctx.companyId) === "autopilot") &&
        !needsHuman
      if (autopilot) {
        const result = applyPlanApproval(ctx.companyId, created, "system", true)
        return sendJson(ctx.res, 201, result.ok ? result.value : created)
      }
      sendJson(ctx.res, 201, created)
    } catch (err) {
      if (!handleHttpError(ctx, err)) throw err
    }
  })

  router.post("/api/plan-proposals/:proposalId/approve", (ctx) => {
    const proposal = findOwned(ctx, repos.planProposals.get(ctx.params.proposalId), "proposal")
    if (!proposal) return
    if (proposal.status !== "pending") {
      return sendError(ctx.res, 400, "invalid_state", `proposal is already ${proposal.status}`)
    }
    const result = applyPlanApproval(ctx.companyId, proposal, BOARD_ASSIGNEE_ID, false)
    if (!result.ok) return sendError(ctx.res, 404, "not_found", result.message)
    sendJson(ctx.res, 200, result.value)
  })

  router.post("/api/plan-proposals/:proposalId/reject", async (ctx) => {
    const body = await ctx.body()
    const proposal = findOwned(ctx, repos.planProposals.get(ctx.params.proposalId), "proposal")
    if (!proposal) return
    if (proposal.status !== "pending") {
      return sendError(ctx.res, 400, "invalid_state", `proposal is already ${proposal.status}`)
    }
    const note = typeof body?.note === "string" ? body.note : null
    const updated = repos.planProposals.setStatus(proposal.id, "rejected", BOARD_ASSIGNEE_ID, note)
    const root = repos.issues.get(proposal.rootIssueId)
    repos.activity.create({
      companyId: ctx.companyId,
      actorId: BOARD_ASSIGNEE_ID,
      actorType: "human",
      actorName: "Board",
      action: "rejected the proposed plan for",
      targetType: "issue",
      targetId: proposal.rootIssueId,
      targetName: root?.identifier ?? proposal.rootIssueId,
    })

    // Re-decompose: if the human left feedback, kick the orchestrator to try
    // again with that note woven in — bounded by an attempt ceiling so a
    // perpetually-rejected plan can't loop forever. Attempts = total proposals
    // ever made for this root.
    const MAX_DECOMPOSE_ATTEMPTS = 3
    const attempts = repos.planProposals.list(ctx.companyId, {
      rootIssueId: proposal.rootIssueId,
    }).length
    let redecomposeRun: string | null = null
    if (note && proposal.proposedByAgentId && root && attempts < MAX_DECOMPOSE_ATTEMPTS) {
      const reprompt =
        DECOMPOSE_PROMPT +
        `\n\nYour previous plan was REJECTED with this feedback: "${note}". ` +
        "Produce a revised plan that addresses it, then call propose_plan again."
      const r = tryStartRun(ctx.companyId, proposal.proposedByAgentId, root.id, {
        prompt: reprompt,
        trigger: "manual",
      })
      if (r.ok) redecomposeRun = r.run.id
    }
    sendJson(ctx.res, 200, {
      proposal: updated,
      redecomposeRun,
      attempts,
      attemptCeiling: MAX_DECOMPOSE_ATTEMPTS,
    })
  })

  // ============ MERGE PROPOSALS (aggregation gate) ============
  router.get("/api/merge-proposals", (ctx) => {
    const status = ctx.query.get("status") as "pending" | "approved" | "rejected" | null
    const rootIssueId = ctx.query.get("rootIssueId") ?? undefined
    sendJson(
      ctx.res,
      200,
      repos.mergeProposals.list(ctx.companyId, { status: status ?? undefined, rootIssueId })
    )
  })

  router.get("/api/merge-proposals/:proposalId", (ctx) => {
    const proposal = findOwned(ctx, repos.mergeProposals.get(ctx.params.proposalId), "proposal")
    if (!proposal) return
    sendJson(ctx.res, 200, proposal)
  })

  router.post("/api/merge-proposals", async (ctx) => {
    const body = await ctx.body()
    const rootRef = body?.rootIssueId
    if (!rootRef || typeof rootRef !== "string") {
      return sendError(ctx.res, 400, "validation_failed", "rootIssueId required")
    }
    if (typeof body?.summary !== "string" || body.summary.trim().length === 0) {
      return sendError(ctx.res, 400, "validation_failed", "summary required")
    }
    try {
      const root = requireOwned(repos.issues.resolve(rootRef), ctx.companyId, "root issue")
      const existing = repos.mergeProposals.pendingForRoot(root.id)
      if (existing) return sendJson(ctx.res, 200, existing) // idempotent
      const children = repos.issues.list(ctx.companyId, { parentId: root.id })
      const proposer = body.proposedByAgentId ? repos.agents.get(body.proposedByAgentId) : null
      if (proposer) requireSameCompany(proposer, ctx.companyId, `proposer agent ${body.proposedByAgentId}`)
      const created = repos.mergeProposals.create({
        companyId: ctx.companyId,
        rootIssueId: root.id,
        proposedByAgentId: proposer?.id ?? null,
        summary: body.summary,
        childIssueIds: children.map((c) => c.id),
      })
      if (root.status !== "in_review" && !repos.issues.isTerminal(root)) {
        repos.issues.update(root.id, { status: "in_review" })
      }
      if (proposer) {
        repos.activity.create({
          companyId: ctx.companyId,
          actorId: proposer.id,
          actorType: "agent",
          actorName: proposer.name,
          action: "submitted a merge summary for",
          targetType: "issue",
          targetId: root.id,
          targetName: root.identifier,
        })
      }
      sendJson(ctx.res, 201, created)
    } catch (err) {
      if (!handleHttpError(ctx, err)) throw err
    }
  })

  router.post("/api/merge-proposals/:proposalId/approve", (ctx) => {
    const proposal = findOwned(ctx, repos.mergeProposals.get(ctx.params.proposalId), "proposal")
    if (!proposal) return
    if (proposal.status !== "pending") {
      return sendError(ctx.res, 400, "invalid_state", `proposal is already ${proposal.status}`)
    }
    const root = repos.issues.get(proposal.rootIssueId)
    if (!root) return sendError(ctx.res, 404, "not_found", "root issue no longer exists")
    if (!repos.issues.isTerminal(root)) repos.issues.update(root.id, { status: "done" })
    const updated = repos.mergeProposals.setStatus(proposal.id, "approved", BOARD_ASSIGNEE_ID)
    repos.activity.create({
      companyId: ctx.companyId,
      actorId: BOARD_ASSIGNEE_ID,
      actorType: "human",
      actorName: "Board",
      action: "approved the merge for",
      targetType: "issue",
      targetId: root.id,
      targetName: root.identifier,
    })
    // Completing the root may resolve its own parent — bubble the merge gate up.
    hooks.scheduler?.propagateCompletion(ctx.companyId, root.parentId)
    // Package the final delivery now that the root is done.
    deliverRoot(repos, ctx.companyId, root.id)
    sendJson(ctx.res, 200, { proposal: updated, issue: repos.issues.get(root.id) })
  })

  router.post("/api/merge-proposals/:proposalId/reject", async (ctx) => {
    const body = await ctx.body()
    const proposal = findOwned(ctx, repos.mergeProposals.get(ctx.params.proposalId), "proposal")
    if (!proposal) return
    if (proposal.status !== "pending") {
      return sendError(ctx.res, 400, "invalid_state", `proposal is already ${proposal.status}`)
    }
    const note = typeof body?.note === "string" ? body.note : null
    // Reopen the named children (default: all of the proposal's children) to todo
    // so the scheduler re-executes them; the root returns to in_progress.
    const reopenIds: string[] = Array.isArray(body?.reopenChildIssueIds)
      ? body.reopenChildIssueIds
      : [...proposal.childIssueIds]
    for (const id of reopenIds) {
      const child = repos.issues.get(id)
      if (child && child.companyId === ctx.companyId && child.parentId === proposal.rootIssueId) {
        repos.issues.update(id, { status: "todo" })
      }
    }
    const root = repos.issues.get(proposal.rootIssueId)
    if (root && !repos.issues.isTerminal(root)) repos.issues.update(root.id, { status: "in_progress" })
    const updated = repos.mergeProposals.setStatus(proposal.id, "rejected", BOARD_ASSIGNEE_ID, note)
    repos.activity.create({
      companyId: ctx.companyId,
      actorId: BOARD_ASSIGNEE_ID,
      actorType: "human",
      actorName: "Board",
      action: "rejected the merge for",
      targetType: "issue",
      targetId: proposal.rootIssueId,
      targetName: root?.identifier ?? proposal.rootIssueId,
    })
    // Re-arm execution of the reopened children.
    const orchestration = hooks.scheduler?.start(ctx.companyId, proposal.rootIssueId) ?? null
    sendJson(ctx.res, 200, { proposal: updated, reopened: reopenIds, orchestration })
  })

  // All blocks-edges for the company (board renders the DAG from these).
  router.get("/api/relations", (ctx) => {
    sendJson(ctx.res, 200, repos.issueRelations.listForCompany(ctx.companyId))
  })

  // ============ VIRTUAL FILE LOCKS (opt-in) ============
  // Cooperative advisory locks so parallel workers can serialize writes to
  // shared files WHEN a task needs it. Off by default (agents only call the
  // acquire/release tools when the orchestrator tells them to). In-memory,
  // keyed `companyId:path` → holder issueId; a lock whose holder issue is
  // resolved is reclaimable, so a crashed worker can't deadlock the path.
  const fileLocks = new Map<string, string>()
  const lockKey = (companyId: string, path: string) => `${companyId}::${path.trim()}`

  router.post("/api/locks/acquire", async (ctx) => {
    const body = await ctx.body()
    const holder = typeof body?.holder === "string" ? body.holder : null
    const paths: string[] = Array.isArray(body?.paths) ? body.paths.filter((p: unknown) => typeof p === "string") : []
    if (!holder || paths.length === 0) {
      return sendError(ctx.res, 400, "validation_failed", "holder + non-empty paths required")
    }
    const conflicts: Array<{ path: string; heldBy: string }> = []
    for (const path of paths) {
      const current = fileLocks.get(lockKey(ctx.companyId, path))
      if (current && current !== holder) {
        const holderIssue = repos.issues.get(current)
        if (holderIssue && !repos.issues.isTerminal(holderIssue)) conflicts.push({ path, heldBy: current })
      }
    }
    if (conflicts.length > 0) return sendJson(ctx.res, 200, { ok: false, conflicts })
    for (const path of paths) fileLocks.set(lockKey(ctx.companyId, path), holder)
    sendJson(ctx.res, 200, { ok: true, granted: paths })
  })

  router.post("/api/locks/release", async (ctx) => {
    const body = await ctx.body()
    const holder = typeof body?.holder === "string" ? body.holder : null
    const paths: string[] = Array.isArray(body?.paths) ? body.paths.filter((p: unknown) => typeof p === "string") : []
    let released = 0
    for (const path of paths) {
      const key = lockKey(ctx.companyId, path)
      if (fileLocks.get(key) === holder) {
        fileLocks.delete(key)
        released++
      }
    }
    sendJson(ctx.res, 200, { ok: true, released })
  })

  router.get("/api/locks", (ctx) => {
    const prefix = `${ctx.companyId}::`
    const held = [...fileLocks.entries()]
      .filter(([k]) => k.startsWith(prefix))
      .map(([k, holder]) => ({ path: k.slice(prefix.length), heldBy: holder }))
    sendJson(ctx.res, 200, held)
  })

  // ============ ACTIVITY ============
  router.get("/api/activity", (ctx) => {
    const targetType = ctx.query.get("targetType") ?? undefined
    const targetId = ctx.query.get("targetId") ?? undefined
    const limitRaw = ctx.query.get("limit")
    const limit = limitRaw ? Math.max(1, Math.min(500, Number(limitRaw))) : undefined
    sendJson(
      ctx.res,
      200,
      repos.activity.list(ctx.companyId, { targetType, targetId, limit })
    )
  })

  // ============ ACP REGISTRY ============
  router.get("/api/acp/registry", async (ctx) => {
    try {
      const reg = await registry.getRegistry()
      sendJson(ctx.res, 200, reg)
    } catch (err) {
      sendError(
        ctx.res,
        503,
        "registry_unavailable",
        err instanceof Error ? err.message : String(err)
      )
    }
  })

  router.get("/api/acp/registry/:registryAgentId", async (ctx) => {
    try {
      const agent = await registry.getAgent(ctx.params.registryAgentId)
      if (!agent) return sendError(ctx.res, 404, "not_found", "registry agent not found")
      sendJson(ctx.res, 200, agent)
    } catch (err) {
      sendError(
        ctx.res,
        503,
        "registry_unavailable",
        err instanceof Error ? err.message : String(err)
      )
    }
  })

  // ============ RUNS ============
  router.get("/api/runs", (ctx) => {
    const agentId = ctx.query.get("agentId") ?? undefined
    const issueId = ctx.query.get("issueId") ?? undefined
    sendJson(ctx.res, 200, repos.runs.list({ agentId, issueId, companyId: ctx.companyId }))
  })

  router.get("/api/runs/stats/daily", (ctx) => {
    const days = Math.max(1, Math.min(60, Number(ctx.query.get("days") ?? 14)))
    sendJson(ctx.res, 200, repos.runs.daily(days))
  })

  router.get("/api/runs/:runId", (ctx) => {
    const run = repos.runs.get(ctx.params.runId)
    if (!run) return sendError(ctx.res, 404, "not_found", "run not found")
    if (!findOwned(ctx, repos.issues.get(run.issueId), "run")) return
    sendJson(ctx.res, 200, run)
  })

  router.post("/api/agents/:agentId/runs", async (ctx) => {
    const body = await ctx.body()
    if (!body?.issueId) {
      return sendError(ctx.res, 400, "validation_failed", "issueId required")
    }
    try {
      const issue =
        repos.issues.get(body.issueId) ?? repos.issues.getByIdentifier(body.issueId)
      if (issue) requireSameCompany(issue, ctx.companyId, `issue ${body.issueId}`)
      const result = tryStartRun(ctx.companyId, ctx.params.agentId, body.issueId, {
        prompt: body.prompt,
      })
      if (!result.ok) {
        const status = result.code === "not_found" ? 404 : 400
        return sendError(ctx.res, status, result.code, result.message)
      }
      sendJson(ctx.res, 201, result.run)
    } catch (err) {
      if (!handleHttpError(ctx, err)) throw err
    }
  })

  router.post("/api/runs/:runId/cancel", async (ctx) => {
    const run = repos.runs.get(ctx.params.runId)
    if (!run) return sendError(ctx.res, 404, "not_found", "run not found")
    if (!findOwned(ctx, repos.issues.get(run.issueId), "run")) return
    await pool.cancelRun(run.id)
    if (run.agentId) repos.agents.setStatus(run.agentId, "idle")
    const updated = repos.runs.get(run.id)
    sendJson(ctx.res, 200, updated)
  })

  router.get("/api/runs/:runId/events", (ctx) => {
    const runId = ctx.params.runId
    const run = repos.runs.get(runId)
    if (!run) return sendError(ctx.res, 404, "not_found", "run not found")
    if (!findOwned(ctx, repos.issues.get(run.issueId), "run")) return

    ctx.res.statusCode = 200
    ctx.res.setHeader("Content-Type", "text/event-stream")
    ctx.res.setHeader("Cache-Control", "no-cache")
    ctx.res.setHeader("Connection", "keep-alive")
    ctx.res.setHeader("Access-Control-Allow-Origin", "*")
    ctx.res.flushHeaders?.()

    const send = (event: RunEvent) => {
      ctx.res.write(`event: ${event.type}\n`)
      ctx.res.write(`data: ${JSON.stringify(event)}\n\n`)
    }

    // replay persisted events first
    for (const event of repos.runs.listEvents(runId)) {
      send(event)
    }

    if (run.status !== "running") {
      ctx.res.end()
      return
    }

    const unsubscribe = pool.subscribe(runId, send)

    const heartbeat = setInterval(() => {
      ctx.res.write(":heartbeat\n\n")
    }, 15000)

    ctx.req.on("close", () => {
      clearInterval(heartbeat)
      unsubscribe()
    })
  })

  // ============ ORCHESTRATIONS (Milestone 1) ============
  // Start autonomously executing the sub-issue DAG under a root issue, and read
  // its aggregate progress. Per-card transitions happen via the normal run
  // lifecycle; these routes drive and observe the coordination layer.
  if (hooks.scheduler) {
    const scheduler = hooks.scheduler

    router.post("/api/orchestrations", async (ctx) => {
      const body = await ctx.body()
      const rootRef = body?.rootIssueId
      if (!rootRef || typeof rootRef !== "string") {
        return sendError(ctx.res, 400, "validation_failed", "rootIssueId required")
      }
      const root = repos.issues.resolve(rootRef)
      if (!findOwned(ctx, root, "issue")) return
      sendJson(ctx.res, 201, scheduler.start(ctx.companyId, root!.id))
    })

    router.get("/api/orchestrations/:rootId", (ctx) => {
      const root = repos.issues.resolve(ctx.params.rootId)
      if (!findOwned(ctx, root, "issue")) return
      sendJson(ctx.res, 200, scheduler.status(ctx.companyId, root!.id))
    })

    // Kick off a decomposition run: the orchestrator agent works the root issue
    // under the DECOMPOSE_PROMPT and calls propose_plan, producing a pending
    // PlanProposal for human approval. The orchestrator is the root's agent
    // assignee unless `agentId` is given explicitly.
    router.post("/api/orchestrations/:rootId/plan", async (ctx) => {
      const body = await ctx.body()
      const root = repos.issues.resolve(ctx.params.rootId)
      if (!findOwned(ctx, root, "issue")) return
      const explicit = typeof body?.agentId === "string" ? body.agentId : null
      const orchestrator =
        explicit ?? root!.assigneeIds.find((a) => a !== BOARD_ASSIGNEE_ID) ?? null
      if (!orchestrator) {
        return sendError(
          ctx.res,
          400,
          "no_orchestrator",
          "root issue has no agent assignee to decompose it; pass agentId"
        )
      }
      const result = tryStartRun(ctx.companyId, orchestrator, root!.id, {
        prompt: typeof body?.prompt === "string" ? body.prompt : DECOMPOSE_PROMPT,
        trigger: "manual",
      })
      if (!result.ok) {
        const status = result.code === "not_found" ? 404 : 400
        return sendError(ctx.res, status, result.code, result.message)
      }
      sendJson(ctx.res, 202, { run: result.run })
    })
  }
}
