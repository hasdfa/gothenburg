import { MesaApiError } from "../src/errors.js"
import { createMesaHttpHandler } from "../src/http.js"

const makeMesaStub = () => {
  const raw = {
    listApiKeys: vi.fn(async () => ({ api_keys: [], has_more: false, next_cursor: null })),
    createApiKey: vi.fn(async () => ({ id: "key-1" })),
    revokeApiKey: vi.fn(async () => ({ success: true })),
    updateApiKey: vi.fn(async () => ({ tags: { updated: "true" } })),
    listWebhookTargets: vi.fn(async () => ({ webhook_targets: [], has_more: false, next_cursor: null })),
    createWebhookTarget: vi.fn(async () => ({ id: "wh-1" })),
    getWebhookTarget: vi.fn(async () => ({ id: "wh-1" })),
    updateWebhookTarget: vi.fn(async () => ({ id: "wh-1", name: "updated" })),
    deleteWebhookTarget: vi.fn(async () => ({ success: true })),
    listRepos: vi.fn(async () => ({ repos: [], has_more: false, next_cursor: null })),
    createRepo: vi.fn(async () => ({ id: "repo-1", name: "demo" })),
    bulkUpdateRepoTags: vi.fn(async () => ({ updated: 1 })),
    getRepo: vi.fn(async () => ({ id: "repo-1", name: "demo" })),
    updateRepo: vi.fn(async () => ({ id: "repo-1", name: "demo-renamed" })),
    deleteRepo: vi.fn(async () => ({ success: true })),
    getContent: vi.fn(async () => ({
      type: "file",
      name: "README.md",
      path: "README.md",
      sha: "sha",
      size: 5,
      encoding: "base64",
      content: Buffer.from("hello").toString("base64"),
      mode: "100644",
    })),
    listBookmarks: vi.fn(async () => ({ bookmarks: [], has_more: false, next_cursor: null })),
    createBookmark: vi.fn(async () => ({ name: "main", change_id: "c1", is_default: true })),
    deleteBookmark: vi.fn(async () => ({ success: true })),
    moveBookmark: vi.fn(async () => ({ name: "main", change_id: "c2", is_default: true, from_change_id: "c1" })),
    mergeBookmark: vi.fn(async () => ({ name: "main", change_id: "c3", is_default: true })),
    listChanges: vi.fn(async () => ({ changes: [], has_more: false, next_cursor: null })),
    createChange: vi.fn(async () => ({ id: "c1" })),
    getChange: vi.fn(async () => ({ id: "c1", files: [], conflicts: [] })),
    updateChange: vi.fn(async () => ({ id: "c1", updated: true })),
    getDiff: vi.fn(async () => ({ entries: [], conflicted_entries: [], stats: {}, truncated: false })),
  }

  const engineWhoami = vi.fn(async () => ({ ok: true }))
  const engineGetOrg = vi.fn(async () => ({ created_at: "2026-05-01T00:00:00.000Z", num_repos: 1 }))
  const engineGetUnifiedDiff = vi.fn(async () => "--- a/file\n+++ b/file\n")

  const engine = {
    whoami: engineWhoami,
    getOrg: engineGetOrg,
    listApiKeys: vi.fn(async (_caller, org, query) => raw.listApiKeys({ path: { org }, query })),
    createApiKey: vi.fn(async (_caller, org, body) => raw.createApiKey({ path: { org }, body })),
    revokeApiKey: vi.fn(async (_caller, org, id) => raw.revokeApiKey({ path: { org, id } })),
    updateApiKey: vi.fn(async (_caller, org, id, body) => raw.updateApiKey({ path: { org, id }, body })),
    listWebhookTargets: vi.fn(async (_caller, org, query) => raw.listWebhookTargets({ path: { org }, query })),
    createWebhookTarget: vi.fn(async (_caller, org, body) => raw.createWebhookTarget({ path: { org }, body })),
    getWebhookTarget: vi.fn(async (_caller, org, id) => raw.getWebhookTarget({ path: { org, webhookTargetId: id } })),
    updateWebhookTarget: vi.fn(async (_caller, org, id, body) => raw.updateWebhookTarget({ path: { org, webhookTargetId: id }, body })),
    deleteWebhookTarget: vi.fn(async (_caller, org, id) => raw.deleteWebhookTarget({ path: { org, webhookTargetId: id } })),
    listRepos: vi.fn(async (_caller, org, query) => raw.listRepos({ path: { org }, query })),
    createRepo: vi.fn(async (_caller, input) => raw.createRepo({ path: { org: input.org }, body: input.body })),
    bulkUpdateRepoTags: vi.fn(async (_caller, org, body) => raw.bulkUpdateRepoTags({ path: { org }, body })),
    getRepo: vi.fn(async (_caller, org, repo) => raw.getRepo({ path: { org, repo } })),
    updateRepo: vi.fn(async (_caller, org, repo, body) => raw.updateRepo({ path: { org, repo }, body })),
    deleteRepo: vi.fn(async (_caller, org, repo) => raw.deleteRepo({ path: { org, repo } })),
    getContent: vi.fn(async (_caller, query) => {
      const { org, repo, ...contentQuery } = query
      return raw.getContent({ path: { org, repo }, query: contentQuery })
    }),
    listBookmarks: vi.fn(async (_caller, org, repo, query) => raw.listBookmarks({ path: { org, repo }, query })),
    createBookmark: vi.fn(async (_caller, input) => raw.createBookmark({ path: { org: input.org, repo: input.repo }, body: input.body })),
    deleteBookmark: vi.fn(async (_caller, org, repo, bookmark) => raw.deleteBookmark({ path: { org, repo, bookmark } })),
    moveBookmark: vi.fn(async (_caller, input) => raw.moveBookmark({ path: { org: input.org, repo: input.repo, bookmark: input.bookmark }, body: input.body })),
    mergeBookmark: vi.fn(async (_caller, org, repo, body) => raw.mergeBookmark({ path: { org, repo }, body })),
    listChanges: vi.fn(async (_caller, org, repo, query) => raw.listChanges({ path: { org, repo }, query })),
    createChange: vi.fn(async (_caller, input) => raw.createChange({ path: { org: input.org, repo: input.repo }, body: input.body })),
    getChange: vi.fn(async (_caller, org, repo, change_id) => raw.getChange({ path: { org, repo, change_id } })),
    patchChange: vi.fn(async (_caller, input) => raw.updateChange({ path: { org: input.org, repo: input.repo, change_id: input.change_id }, body: input.body })),
    getDiff: vi.fn(async (_caller, org, repo, query) => raw.getDiff({ path: { org, repo }, query })),
    getUnifiedDiff: engineGetUnifiedDiff,
  }

  const mesa = {
    raw,
    resolveOrg: vi.fn(async () => "acme"),
    authenticate: vi.fn(async () => ({ org: "acme", scopes: ["admin"] })),
    engine: vi.fn(async () => engine),
    engineWhoami,
    engineGetOrg,
    engineGetUnifiedDiff,
  }

  return mesa
}

describe("createMesaHttpHandler", () => {
  it("serves health, app, and auth-protected whoami routes", async () => {
    const mesa = makeMesaStub()
    const handler = createMesaHttpHandler(mesa as never)

    expect(await (await handler(new Request("https://mesa.test/health"))).json()).toEqual({ status: "ok" })
    expect(await (await handler(new Request("https://mesa.test/api/app"))).json()).toMatchObject({
      name: "Gothenburg",
      mode: "mesa",
    })

    const unauthorized = await handler(new Request("https://mesa.test/whoami"))
    expect(unauthorized.status).toBe(401)
    expect(await unauthorized.json()).toEqual({
      error: {
        code: "UNAUTHORIZED",
        message: "Missing Bearer token.",
      },
    })

    const whoami = await handler(new Request("https://mesa.test/whoami", {
      headers: { authorization: "Bearer token" },
    }))
    expect(whoami.status).toBe(200)
    expect(await whoami.json()).toEqual({ ok: true })
    expect(mesa.resolveOrg).toHaveBeenCalledTimes(2)
    expect(mesa.authenticate).toHaveBeenCalledTimes(1)
    expect(mesa.authenticate).toHaveBeenCalledWith("acme", "token")
  })

  it("dispatches Mesa resources to the matching raw handlers", async () => {
    const mesa = makeMesaStub()
    const handler = createMesaHttpHandler(mesa as never)
    const headers = { authorization: "Bearer token" }

    await handler(new Request("https://mesa.test/acme", { headers }))
    expect(mesa.engineGetOrg).toHaveBeenCalled()

    await handler(new Request("https://mesa.test/acme/api-keys?scope=admin", { headers }))
    expect(mesa.raw.listApiKeys).toHaveBeenCalledWith({
      path: { org: "acme" },
      query: { scope: "admin" },
    })

    await handler(new Request("https://mesa.test/acme/api-keys", {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "admin" }),
    }))
    expect(mesa.raw.createApiKey).toHaveBeenCalledWith({
      path: { org: "acme" },
      body: { name: "admin" },
    })

    await handler(new Request("https://mesa.test/acme/api-keys/key-1", {
      method: "PATCH",
      headers,
      body: JSON.stringify({ tags: { team: "platform" } }),
    }))
    expect(mesa.raw.updateApiKey).toHaveBeenCalledWith({
      path: { org: "acme", id: "key-1" },
      body: { tags: { team: "platform" } },
    })

    await handler(new Request("https://mesa.test/acme/api-keys/key-1", { method: "DELETE", headers }))
    expect(mesa.raw.revokeApiKey).toHaveBeenCalledWith({
      path: { org: "acme", id: "key-1" },
    })
    await handler(new Request("https://mesa.test/acme/api-keys/key-1", { method: "POST", headers }))
    expect(mesa.raw.revokeApiKey).toHaveBeenCalledTimes(2)

    await handler(new Request("https://mesa.test/acme/webhook-targets?limit=2", { headers }))
    expect(mesa.raw.listWebhookTargets).toHaveBeenCalledWith({
      path: { org: "acme" },
      query: { limit: "2" },
    })

    await handler(new Request("https://mesa.test/acme/webhook-targets", {
      method: "POST",
      headers,
      body: JSON.stringify({ url: "https://hooks.test" }),
    }))
    expect(mesa.raw.createWebhookTarget).toHaveBeenCalledWith({
      path: { org: "acme" },
      body: { url: "https://hooks.test" },
    })

    await handler(new Request("https://mesa.test/acme/webhook-targets/wh-1", { headers }))
    expect(mesa.raw.getWebhookTarget).toHaveBeenCalledWith({
      path: { org: "acme", webhookTargetId: "wh-1" },
    })

    await handler(new Request("https://mesa.test/acme/webhook-targets/wh-1", {
      method: "PATCH",
      headers,
      body: JSON.stringify({ name: "updated" }),
    }))
    expect(mesa.raw.updateWebhookTarget).toHaveBeenCalledWith({
      path: { org: "acme", webhookTargetId: "wh-1" },
      body: { name: "updated" },
    })

    await handler(new Request("https://mesa.test/acme/webhook-targets/wh-1", { method: "DELETE", headers }))
    expect(mesa.raw.deleteWebhookTarget).toHaveBeenCalledWith({
      path: { org: "acme", webhookTargetId: "wh-1" },
    })

    await handler(new Request("https://mesa.test/acme/repos?tags=team=platform", { headers }))
    expect(mesa.raw.listRepos).toHaveBeenCalledWith({
      path: { org: "acme" },
      query: { tags: "team=platform" },
    })

    await handler(new Request("https://mesa.test/acme/repos", {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "demo" }),
    }))
    expect(mesa.raw.createRepo).toHaveBeenCalledWith({
      path: { org: "acme" },
      body: { name: "demo" },
    })

    await handler(new Request("https://mesa.test/acme/repos/tags", {
      method: "PATCH",
      headers,
      body: JSON.stringify({ repo_ids: ["repo-1"], action: "set", key: "env", value: "prod" }),
    }))
    expect(mesa.raw.bulkUpdateRepoTags).toHaveBeenCalled()
    await handler(new Request("https://mesa.test/acme/repos/tags", {
      method: "POST",
      headers,
      body: JSON.stringify({ repo_ids: ["repo-1"], action: "set", key: "env", value: "prod" }),
    }))
    expect(mesa.raw.bulkUpdateRepoTags).toHaveBeenCalledTimes(2)

    await handler(new Request("https://mesa.test/acme/demo", { headers }))
    expect(mesa.raw.getRepo).toHaveBeenCalledWith({
      path: { org: "acme", repo: "demo" },
    })

    await handler(new Request("https://mesa.test/acme/demo", {
      method: "PATCH",
      headers,
      body: JSON.stringify({ name: "demo-renamed" }),
    }))
    expect(mesa.raw.updateRepo).toHaveBeenCalledWith({
      path: { org: "acme", repo: "demo" },
      body: { name: "demo-renamed" },
    })

    await handler(new Request("https://mesa.test/acme/demo", { method: "DELETE", headers }))
    expect(mesa.raw.deleteRepo).toHaveBeenCalledWith({
      path: { org: "acme", repo: "demo" },
    })

    const contentJson = await handler(new Request("https://mesa.test/acme/demo/content?path=README.md", { headers }))
    expect(contentJson.status).toBe(200)
    expect(mesa.raw.getContent).toHaveBeenCalledWith({
      path: { org: "acme", repo: "demo" },
      query: { path: "README.md" },
    })

    const contentBytes = await handler(new Request("https://mesa.test/acme/demo/content?path=README.md", {
      headers: {
        ...headers,
        accept: "application/octet-stream",
      },
    }))
    expect(await contentBytes.text()).toBe("hello")

    await handler(new Request("https://mesa.test/acme/demo/bookmarks?limit=10", { headers }))
    expect(mesa.raw.listBookmarks).toHaveBeenCalled()

    await handler(new Request("https://mesa.test/acme/demo/bookmarks", {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "feature", change_id: "c1" }),
    }))
    expect(mesa.raw.createBookmark).toHaveBeenCalled()

    await handler(new Request("https://mesa.test/acme/demo/bookmarks/merge", {
      method: "POST",
      headers,
      body: JSON.stringify({ target: "main", source: "feature" }),
    }))
    expect(mesa.raw.mergeBookmark).toHaveBeenCalled()

    await handler(new Request("https://mesa.test/acme/demo/bookmarks/main", {
      method: "PATCH",
      headers,
      body: JSON.stringify({ change_id: "c2" }),
    }))
    expect(mesa.raw.moveBookmark).toHaveBeenCalled()

    await handler(new Request("https://mesa.test/acme/demo/bookmarks/main", { method: "DELETE", headers }))
    expect(mesa.raw.deleteBookmark).toHaveBeenCalled()

    await handler(new Request("https://mesa.test/acme/demo/changes?bookmark=main", { headers }))
    expect(mesa.raw.listChanges).toHaveBeenCalled()

    await handler(new Request("https://mesa.test/acme/demo/changes", {
      method: "POST",
      headers,
      body: JSON.stringify({ base_change_id: "root" }),
    }))
    expect(mesa.raw.createChange).toHaveBeenCalled()

    await handler(new Request("https://mesa.test/acme/demo/changes/c1", { headers }))
    expect(mesa.raw.getChange).toHaveBeenCalled()

    await handler(new Request("https://mesa.test/acme/demo/changes/c1", {
      method: "PATCH",
      headers,
      body: JSON.stringify({ message: "updated" }),
    }))
    expect(mesa.raw.updateChange).toHaveBeenCalled()

    await handler(new Request("https://mesa.test/acme/demo/diff?base_change_id=a&head_change_id=b", { headers }))
    expect(mesa.raw.getDiff).toHaveBeenCalled()

    const textDiff = await handler(new Request("https://mesa.test/acme/demo/diff?base_change_id=a&head_change_id=b", {
      headers: {
        ...headers,
        accept: "text/plain",
      },
    }))
    expect(await textDiff.text()).toContain("--- a/file")
  })

  it("translates route and internal errors into HTTP responses", async () => {
    const mesa = makeMesaStub()
    mesa.raw.getContent.mockRejectedValueOnce(new MesaApiError(406, "NOT_ACCEPTABLE", "bad content", { path: "README.md" }))
    mesa.raw.getContent.mockRejectedValueOnce(Object.assign(new Error("no secret"), { name: "MissingWebhookSecretError" }))
    mesa.raw.getContent.mockResolvedValueOnce({
      type: "dir",
      name: "",
      path: "",
      sha: "dir",
      child_count: 0,
      entries: [],
    })
    mesa.engineGetUnifiedDiff.mockRejectedValueOnce(Object.assign(new Error("bad signature"), { name: "MesaWebhookVerificationError" }))
    mesa.raw.getRepo.mockRejectedValueOnce(new Error("boom"))

    const handler = createMesaHttpHandler(mesa as never)
    const headers = { authorization: "Bearer token" }

    const apiError = await handler(new Request("https://mesa.test/acme/demo/content", { headers }))
    expect(apiError.status).toBe(406)
    expect(await apiError.json()).toEqual({
      error: {
        code: "NOT_ACCEPTABLE",
        message: "bad content",
        details: { path: "README.md" },
      },
    })

    const missingSecret = await handler(new Request("https://mesa.test/acme/demo/content", { headers }))
    expect(missingSecret.status).toBe(400)

    const octetStreamDir = await handler(new Request("https://mesa.test/acme/demo/content", {
      headers: {
        ...headers,
        accept: "application/octet-stream",
      },
    }))
    expect(octetStreamDir.status).toBe(406)

    const verification = await handler(new Request("https://mesa.test/acme/demo/diff?base_change_id=a&head_change_id=b", {
      headers: {
        ...headers,
        accept: "text/plain",
      },
    }))
    expect(verification.status).toBe(401)

    const internal = await handler(new Request("https://mesa.test/acme/demo", { headers }))
    expect(internal.status).toBe(500)
    expect(await internal.json()).toEqual({
      error: {
        code: "INTERNAL_ERROR",
        message: "boom",
      },
    })

    const notFound = await handler(new Request("https://mesa.test/acme/demo/unknown", { headers }))
    expect(notFound.status).toBe(404)
  })
})
