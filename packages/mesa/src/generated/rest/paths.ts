/**
 * Generated REST paths — typed enumeration of the routes exposed by the
 * Mesa-compatible HTTP service. The shapes here track the upstream Mesa
 * OpenAPI document and are kept in sync manually because we own the
 * implementation.
 */

export type HttpMethod = "GET" | "POST" | "PATCH" | "DELETE"

export type RouteSpec = {
  readonly method: HttpMethod
  readonly path: string
}

export const routes = {
  whoami: { method: "GET", path: "/whoami" },
  org: { method: "GET", path: "/:org" },
  apiKeys: {
    list: { method: "GET", path: "/:org/api-keys" },
    create: { method: "POST", path: "/:org/api-keys" },
    revoke: { method: "DELETE", path: "/:org/api-keys/:id" },
    update: { method: "PATCH", path: "/:org/api-keys/:id" },
  },
  webhookTargets: {
    list: { method: "GET", path: "/:org/webhook-targets" },
    create: { method: "POST", path: "/:org/webhook-targets" },
    get: { method: "GET", path: "/:org/webhook-targets/:webhookTargetId" },
    update: { method: "PATCH", path: "/:org/webhook-targets/:webhookTargetId" },
    delete: { method: "DELETE", path: "/:org/webhook-targets/:webhookTargetId" },
  },
  repos: {
    list: { method: "GET", path: "/:org/repos" },
    create: { method: "POST", path: "/:org/repos" },
    bulkTags: { method: "PATCH", path: "/:org/repos/tags" },
    get: { method: "GET", path: "/:org/:repo" },
    update: { method: "PATCH", path: "/:org/:repo" },
    delete: { method: "DELETE", path: "/:org/:repo" },
  },
  content: {
    get: { method: "GET", path: "/:org/:repo/content" },
  },
  bookmarks: {
    list: { method: "GET", path: "/:org/:repo/bookmarks" },
    create: { method: "POST", path: "/:org/:repo/bookmarks" },
    delete: { method: "DELETE", path: "/:org/:repo/bookmarks/:bookmark" },
    move: { method: "PATCH", path: "/:org/:repo/bookmarks/:bookmark" },
    merge: { method: "POST", path: "/:org/:repo/bookmarks/merge" },
  },
  changes: {
    list: { method: "GET", path: "/:org/:repo/changes" },
    create: { method: "POST", path: "/:org/:repo/changes" },
    get: { method: "GET", path: "/:org/:repo/changes/:change_id" },
    patch: { method: "PATCH", path: "/:org/:repo/changes/:change_id" },
  },
  diff: {
    get: { method: "GET", path: "/:org/:repo/diff" },
  },
} as const satisfies Record<string, RouteSpec | Record<string, RouteSpec>>

export type Routes = typeof routes
