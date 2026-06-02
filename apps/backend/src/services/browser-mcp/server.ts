/**
 * Browser-actuator MCP server.
 *
 * Gives an agent its own web browser — the universal actuator for steps that
 * are UI-only (e.g. minting a Shopify Admin API token, ad-manager setup).
 * Spawned per-run by AcpClientPool, scoped to one (company, agent) so each
 * agent keeps a persistent identity (cookies/sessions) across runs — the
 * "each agent has its own browser" mechanic.
 *
 * Backend tiers:
 *   1. Local full Chrome via Playwright `launchPersistentContext` with a
 *      per-(company,agent) profile dir. Headed-capable, real Chrome channel.
 *   2. Steel.dev cloud browser (CDP) as a fallback for bot-protected / CAPTCHA
 *      / 2FA flows — used when STEEL_MODE=force, or when the local launch fails
 *      and STEEL_API_KEY is set. Steel can autosolve CAPTCHAs.
 *
 * Tools: browser_navigate · browser_read · browser_click · browser_type ·
 *        browser_screenshot · browser_wait
 */

import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { Server } from "@modelcontextprotocol/sdk/server/index.js"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js"
import { chromium, type Browser, type BrowserContext, type Page } from "playwright"

const COMPANY_ID = process.env.PAPERCLIP_COMPANY_ID ?? "default"
const AGENT_ID = process.env.PAPERCLIP_AGENT_ID ?? "default"
const PROFILE_ROOT = process.env.BROWSER_PROFILE_ROOT ?? join(process.env.HOME ?? ".", ".paperclip", "browser-profiles")
const PROFILE_DIR = join(PROFILE_ROOT, COMPANY_ID, AGENT_ID)
const HEADLESS = process.env.BROWSER_HEADLESS !== "0"
const STEEL_API_KEY = process.env.STEEL_API_KEY ?? ""
const STEEL_MODE = process.env.STEEL_MODE ?? "" // "force" → always use Steel
const SCREENSHOT_DIR = process.env.BROWSER_SCREENSHOT_DIR ?? join(PROFILE_DIR, "screenshots")

let page: Page | null = null
let backend = "local"

/** Connect to a Steel.dev cloud browser session over CDP (CAPTCHA autosolve). */
const connectSteel = async (): Promise<Page> => {
  // Create a session, then attach Playwright over CDP. Endpoints per Steel docs;
  // exercised only when a key is provided.
  const res = await fetch("https://api.steel.dev/v1/sessions", {
    method: "POST",
    headers: { "steel-api-key": STEEL_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ solveCaptcha: true }),
  })
  const session = (await res.json()) as { id: string }
  const browser: Browser = await chromium.connectOverCDP(
    `wss://connect.steel.dev?apiKey=${STEEL_API_KEY}&sessionId=${session.id}`
  )
  backend = `steel:${session.id}`
  const ctx = browser.contexts()[0] ?? (await browser.newContext())
  return ctx.pages()[0] ?? (await ctx.newPage())
}

/** Launch local full Chrome with this agent's persistent profile. */
const launchLocal = async (): Promise<Page> => {
  await mkdir(PROFILE_DIR, { recursive: true })
  const ctx: BrowserContext = await chromium.launchPersistentContext(PROFILE_DIR, {
    channel: "chrome",
    headless: HEADLESS,
    viewport: { width: 1280, height: 900 },
  })
  backend = "local-chrome"
  return ctx.pages()[0] ?? (await ctx.newPage())
}

const ensurePage = async (): Promise<Page> => {
  if (page) return page
  if (STEEL_API_KEY && STEEL_MODE === "force") {
    page = await connectSteel()
    return page
  }
  try {
    page = await launchLocal()
  } catch (err) {
    if (STEEL_API_KEY) {
      process.stderr.write(`[browser-mcp] local launch failed, falling back to Steel: ${String(err)}\n`)
      page = await connectSteel()
    } else {
      throw err
    }
  }
  return page
}

const tools = [
  {
    name: "browser_navigate",
    description: "Open a URL in your browser. Returns the page title and final URL.",
    inputSchema: { type: "object", properties: { url: { type: "string" } }, required: ["url"], additionalProperties: false },
  },
  {
    name: "browser_read",
    description:
      "Read the current page as text so you can decide what to do next. Optionally pass a CSS selector to read just that region.",
    inputSchema: { type: "object", properties: { selector: { type: "string" } }, additionalProperties: false },
  },
  {
    name: "browser_click",
    description: "Click an element by CSS selector or visible text.",
    inputSchema: {
      type: "object",
      properties: { selector: { type: "string" }, text: { type: "string" } },
      additionalProperties: false,
    },
  },
  {
    name: "browser_type",
    description: "Type into an input (CSS selector). Set submit=true to press Enter after.",
    inputSchema: {
      type: "object",
      properties: { selector: { type: "string" }, text: { type: "string" }, submit: { type: "boolean" } },
      required: ["selector", "text"],
      additionalProperties: false,
    },
  },
  {
    name: "browser_screenshot",
    description: "Capture a screenshot of the current page; returns the saved file path.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "browser_wait",
    description: "Wait for a CSS selector to appear, or for a number of milliseconds.",
    inputSchema: {
      type: "object",
      properties: { selector: { type: "string" }, ms: { type: "number" } },
      additionalProperties: false,
    },
  },
]

const ok = (payload: unknown) => ({
  content: [{ type: "text" as const, text: typeof payload === "string" ? payload : JSON.stringify(payload, null, 2) }],
})
const fail = (message: string) => ({ isError: true, content: [{ type: "text" as const, text: message }] })

const handleCall = async (name: string, args: Record<string, unknown>) => {
  const p = await ensurePage()
  switch (name) {
    case "browser_navigate": {
      await p.goto(String(args.url), { waitUntil: "domcontentloaded", timeout: 45000 })
      return ok({ backend, title: await p.title(), url: p.url() })
    }
    case "browser_read": {
      const sel = typeof args.selector === "string" ? args.selector : "body"
      const text = await p.locator(sel).first().innerText({ timeout: 10000 }).catch(() => "")
      return ok({ url: p.url(), text: text.replace(/\n{3,}/g, "\n\n").slice(0, 6000) })
    }
    case "browser_click": {
      if (typeof args.selector === "string") await p.locator(args.selector).first().click({ timeout: 15000 })
      else if (typeof args.text === "string") await p.getByText(args.text, { exact: false }).first().click({ timeout: 15000 })
      else return fail("click needs selector or text")
      return ok({ ok: true, url: p.url() })
    }
    case "browser_type": {
      await p.locator(String(args.selector)).first().fill(String(args.text), { timeout: 15000 })
      if (args.submit) await p.keyboard.press("Enter")
      return ok({ ok: true })
    }
    case "browser_screenshot": {
      await mkdir(SCREENSHOT_DIR, { recursive: true })
      const path = join(SCREENSHOT_DIR, `shot-${Date.now()}.png`)
      await p.screenshot({ path })
      return ok({ path })
    }
    case "browser_wait": {
      if (typeof args.selector === "string") await p.locator(args.selector).first().waitFor({ timeout: 30000 })
      else await p.waitForTimeout(typeof args.ms === "number" ? args.ms : 1000)
      return ok({ ok: true })
    }
    default:
      return fail(`unknown tool: ${name}`)
  }
}

const server = new Server({ name: "browser", version: "0.1.0" }, { capabilities: { tools: {} } })
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }))
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const name = request.params.name
  const args = (request.params.arguments ?? {}) as Record<string, unknown>
  try {
    return await handleCall(name, args)
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err))
  }
})

const transport = new StdioServerTransport()
await server.connect(transport)
