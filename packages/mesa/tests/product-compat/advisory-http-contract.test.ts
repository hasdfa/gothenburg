import { routes, type Routes } from "../../src/generated/rest/index.js"

type RouteSpec = {
  readonly method: string
  readonly path: string
}

type RouteMismatch = {
  id: string
  expected?: RouteSpec
  actual?: RouteSpec
}

const expectedSupportedRoutes = {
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
} as const satisfies Routes

const isRouteSpec = (value: unknown): value is RouteSpec => {
  return Boolean(
    value
      && typeof value === "object"
      && "method" in value
      && "path" in value,
  )
}

const flattenRoutes = (tree: unknown, prefix = ""): Map<string, RouteSpec> => {
  const flattened = new Map<string, RouteSpec>()

  if (isRouteSpec(tree)) {
    flattened.set(prefix, tree)
    return flattened
  }

  if (!tree || typeof tree !== "object") {
    return flattened
  }

  for (const [key, value] of Object.entries(tree)) {
    const childPrefix = prefix ? `${prefix}.${key}` : key
    for (const [id, route] of flattenRoutes(value, childPrefix)) {
      flattened.set(id, route)
    }
  }

  return flattened
}

const compareRouteCatalogs = () => {
  const expected = flattenRoutes(expectedSupportedRoutes)
  const actual = flattenRoutes(routes)
  const ids = Array.from(new Set([...expected.keys(), ...actual.keys()])).sort()
  const mismatches: RouteMismatch[] = []

  for (const id of ids) {
    const expectedRoute = expected.get(id)
    const actualRoute = actual.get(id)
    if (
      expectedRoute?.method !== actualRoute?.method
        || expectedRoute?.path !== actualRoute?.path
    ) {
      mismatches.push({ id, expected: expectedRoute, actual: actualRoute })
    }
  }

  return mismatches
}

const formatRoute = (route?: RouteSpec) => route ? `${route.method} ${route.path}` : "<missing>"

const formatAdvisoryReport = (mismatches: RouteMismatch[]) => {
  const lines = ["Advisory HTTP parity report"]
  if (mismatches.length === 0) {
    lines.push("PASS supported route catalog matches the curated upstream surface.")
    return lines.join("\n")
  }

  for (const mismatch of mismatches) {
    lines.push(`MISMATCH ${mismatch.id}: expected ${formatRoute(mismatch.expected)}, actual ${formatRoute(mismatch.actual)}`)
  }

  return lines.join("\n")
}

describe("Mesa advisory HTTP contract", () => {
  it("reports curated upstream route catalog differences for the supported Mesa surface", () => {
    const report = formatAdvisoryReport(compareRouteCatalogs())
    console.info(`\n${report}`)
    expect(report).toContain("Advisory HTTP parity report")
  })
})
