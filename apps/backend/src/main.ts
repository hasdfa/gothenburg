import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import { join, resolve } from "node:path"
import { homedir } from "node:os"
import { fileURLToPath } from "node:url"

// Best-effort: load the repo-root .env (keys + PAPERCLIP_VIKING_* config) so a
// plain `pnpm dev:backend` picks up local secrets without a process manager.
// Existing process.env always wins. No-op if the file or API is unavailable.
try {
  const rootEnv = resolve(fileURLToPath(import.meta.url), "../../../../.env")
  ;(process as { loadEnvFile?: (p: string) => void }).loadEnvFile?.(rootEnv)
} catch {
  /* no .env or unsupported runtime — fine */
}
import { PAPERCLIP_COMPANY_HEADER, PAPERCLIP_COMPANY_QUERY } from "@gothenburg/protocol"
import { Router, readJsonBody, sendError } from "./lib/router.js"
import { openDatabase } from "./db/schema.js"
import { getFallbackCompanyId, seedDefaultCompanyIfRequested } from "./db/seed.js"
import { buildRepos } from "./services/Repos.js"
import { AcpRegistryService } from "./services/AcpRegistry.js"
import { AcpClientPool } from "./services/AcpClientPool.js"
import { Scheduler } from "./services/Scheduler.js"
import { registerHandlers } from "./handlers/index.js"

const port = Number(process.env.PORT ?? 3001)

const dbPath = process.env.PAPERCLIP_DB_PATH ?? join(homedir(), ".paperclip", "db.sqlite")
const registryCachePath =
  process.env.PAPERCLIP_REGISTRY_CACHE ?? join(homedir(), ".paperclip", "acp-registry.json")

const db = openDatabase(dbPath)
seedDefaultCompanyIfRequested(db)
const repos = buildRepos(db)
const registry = new AcpRegistryService(registryCachePath)
const pool = new AcpClientPool(repos)
const scheduler = new Scheduler(repos, {
  maxConcurrency: Number(process.env.PAPERCLIP_MAX_CONCURRENCY ?? 4),
  maxRuns: Number(process.env.PAPERCLIP_MAX_RUNS ?? 200),
  maxRecoveries: Number(process.env.PAPERCLIP_MAX_RECOVERIES ?? 1),
})
scheduler.startSafetyTimer()

// Cached so the fallback path doesn't run a SELECT on every request. Reads
// the DB lazily on first miss; busted on company creation by `registerHandlers`
// via `onCompaniesChanged()`.
let cachedFallback: string | null | undefined = undefined
const resolveFallbackCompanyId = (): string | null => {
  if (cachedFallback !== undefined) return cachedFallback
  cachedFallback = getFallbackCompanyId(db)
  return cachedFallback
}
const onCompaniesChanged = () => {
  cachedFallback = undefined
}

const router = new Router()
registerHandlers(router, repos, registry, pool, { onCompaniesChanged, scheduler })

const GLOBAL_ROUTES: ReadonlyArray<{ method: string; pattern: RegExp }> = [
  { method: "GET", pattern: /^\/health$/ },
  { method: "GET", pattern: /^\/api\/companies$/ },
  { method: "POST", pattern: /^\/api\/companies$/ },
  { method: "GET", pattern: /^\/api\/companies\/[^/]+$/ },
]

const isGlobalRoute = (method: string, pathname: string): boolean =>
  GLOBAL_ROUTES.some((r) => r.method === method.toUpperCase() && r.pattern.test(pathname))

router.get("/health", (ctx) => {
  ctx.res.statusCode = 200
  ctx.res.setHeader("Content-Type", "application/json")
  ctx.res.end(JSON.stringify({ status: "ok" }))
})

const setCors = (res: ServerResponse) => {
  res.setHeader("Access-Control-Allow-Origin", "*")
  res.setHeader("Access-Control-Allow-Headers", "*")
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS")
  res.setHeader("Access-Control-Expose-Headers", "*")
}

let fallbackWarned = false

const resolveCompanyId = (
  req: IncomingMessage,
  url: URL,
  pathname: string,
  method: string
): { ok: true; companyId: string } | { ok: false } => {
  const headerRaw = req.headers[PAPERCLIP_COMPANY_HEADER.toLowerCase()]
  const fromHeader = Array.isArray(headerRaw) ? headerRaw[0] : headerRaw
  const fromQuery = url.searchParams.get(PAPERCLIP_COMPANY_QUERY)
  const explicit = fromHeader?.trim() || fromQuery?.trim() || null

  if (explicit) return { ok: true, companyId: explicit }
  // Global routes (companies CRUD, /health) don't need company scope at all —
  // their handlers ignore ctx.companyId. Empty string keeps the type honest.
  if (isGlobalRoute(method, pathname)) return { ok: true, companyId: "" }

  const fallback = resolveFallbackCompanyId()
  if (fallback) {
    if (!fallbackWarned) {
      console.warn(
        `[paperclip] no ${PAPERCLIP_COMPANY_HEADER} header — falling back to oldest company. ` +
          "The dashboard should send the header on every request."
      )
      fallbackWarned = true
    }
    return { ok: true, companyId: fallback }
  }
  return { ok: false }
}

const handleRequest = async (req: IncomingMessage, res: ServerResponse) => {
  setCors(res)
  if (req.method === "OPTIONS") {
    res.statusCode = 204
    res.end()
    return
  }

  const method = req.method ?? "GET"
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? `localhost:${port}`}`)
  const matched = router.match(method, url.pathname)

  if (!matched) {
    return sendError(res, 404, "not_found", `no route for ${method} ${url.pathname}`)
  }

  const resolved = resolveCompanyId(req, url, url.pathname, method)
  if (!resolved.ok) {
    return sendError(
      res,
      409,
      "no_company",
      "no companies exist yet. POST /api/companies to create one."
    )
  }

  let bodyCache: any = undefined
  let bodyRead = false
  const ctx = {
    req,
    res,
    params: matched.params,
    query: url.searchParams,
    body: async () => {
      if (!bodyRead) {
        bodyCache = await readJsonBody(req)
        bodyRead = true
      }
      return bodyCache
    },
    companyId: resolved.companyId,
  }

  try {
    await matched.handler(ctx)
  } catch (err) {
    console.error("handler error", err)
    if (!res.headersSent) {
      sendError(res, 500, "internal_error", err instanceof Error ? err.message : String(err))
    }
  }
}

const server = createServer((req, res) => {
  void handleRequest(req, res)
})

server.listen(port, () => {
  console.log(`Backend running on http://localhost:${port}`)
  console.log(`SQLite: ${dbPath}`)
})
