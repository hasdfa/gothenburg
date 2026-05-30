import type { IncomingMessage, ServerResponse } from "node:http"

export type RouteContext = {
  req: IncomingMessage
  res: ServerResponse
  params: Record<string, string>
  query: URLSearchParams
  body: () => Promise<any>
  companyId: string
}

export type RouteHandler = (ctx: RouteContext) => Promise<void> | void

type RouteEntry = {
  method: string
  pattern: RegExp
  paramNames: string[]
  handler: RouteHandler
}

const compile = (path: string): { pattern: RegExp; paramNames: string[] } => {
  const paramNames: string[] = []
  const escaped = path
    .split("/")
    .map((seg) => {
      if (seg.startsWith(":")) {
        paramNames.push(seg.slice(1))
        return "([^/]+)"
      }
      return seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    })
    .join("/")
  return { pattern: new RegExp(`^${escaped}$`), paramNames }
}

export class Router {
  private routes: RouteEntry[] = []

  on(method: string, path: string, handler: RouteHandler): void {
    const { pattern, paramNames } = compile(path)
    this.routes.push({ method: method.toUpperCase(), pattern, paramNames, handler })
  }

  get(path: string, handler: RouteHandler) { this.on("GET", path, handler) }
  post(path: string, handler: RouteHandler) { this.on("POST", path, handler) }
  patch(path: string, handler: RouteHandler) { this.on("PATCH", path, handler) }
  put(path: string, handler: RouteHandler) { this.on("PUT", path, handler) }
  delete(path: string, handler: RouteHandler) { this.on("DELETE", path, handler) }

  match(method: string, pathname: string): { handler: RouteHandler; params: Record<string, string> } | null {
    for (const route of this.routes) {
      if (route.method !== method.toUpperCase()) continue
      const m = pathname.match(route.pattern)
      if (!m) continue
      const params: Record<string, string> = {}
      route.paramNames.forEach((name, i) => {
        params[name] = decodeURIComponent(m[i + 1] ?? "")
      })
      return { handler: route.handler, params }
    }
    return null
  }
}

export async function readJsonBody(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  if (chunks.length === 0) return undefined
  const text = Buffer.concat(chunks).toString("utf8")
  if (!text) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

export const sendJson = (res: ServerResponse, status: number, body: any): void => {
  res.statusCode = status
  res.setHeader("Content-Type", "application/json")
  res.setHeader("Access-Control-Allow-Origin", "*")
  res.setHeader("Access-Control-Allow-Headers", "*")
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS")
  res.end(JSON.stringify(body))
}

export const sendError = (res: ServerResponse, status: number, code: string, message: string, details?: unknown) => {
  sendJson(res, status, { error: message, code, details })
}
