import { SIGNATURE_HEADER, sign } from "../../src/engine.js"
import { ROOT_CHANGE_ID } from "../../src/types.js"
import {
  b64,
  captureCapability,
  emitProductCompatibilityReport,
  formatProductCompatibility,
  invokeJson,
  scoreProductCompatibility,
  withTestMesa,
} from "./helpers.js"

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

describe("Mesa product compatibility", () => {
  it("matches the docs-driven API, SDK, and app filesystem workflows at >= 90%", async () => {
    const results = [
      await captureCapability("sdk-default-org-workflow", async () =>
        withTestMesa(async ({ mesa }) => {
          const repo = await mesa.repos.create({
            name: "sdk-workspace",
            tags: { team: "agents" },
          })

          const change = await mesa.changes.create({
            repo: repo.name,
            base_change_id: ROOT_CHANGE_ID,
            message: "Seed workspace",
            files: [
              { path: "README.md", content: b64("hello mesa\n"), encoding: "base64" },
            ],
          })

          await mesa.bookmarks.move({
            repo: repo.name,
            bookmark: "main",
            change_id: change.id,
          })

          expect(await mesa.org.get()).toMatchObject({ num_repos: 1 })
          expect((await mesa.bookmarks.list({ repo: repo.name })).bookmarks.map((bookmark) => bookmark.name)).toContain("main")

          const patched = await mesa.repos.update({
            repo: repo.name,
            tags: {
              team: null,
              tier: "core",
            },
          })
          expect(patched.tags).toEqual({ tier: "core" })

          const readme = await mesa.content.get({ repo: repo.name, path: "README.md" })
          expect(readme).toMatchObject({ type: "file", path: "README.md" })
          if (readme.type !== "file") {
            throw new Error("Expected README.md to be returned as a file.")
          }

          expect(Buffer.from(readme.content, "base64").toString("utf8")).toBe("hello mesa\n")
        }),
      ),
      await captureCapability("versioned-storage-change-builder", async () =>
        withTestMesa(async ({ mesa }) => {
          const repo = await mesa.repos.create({ name: "artifact-store" })

          const initial = await mesa.changes.create({
            repo: repo.name,
            base_change_id: ROOT_CHANGE_ID,
            message: "Initial import",
            files: [
              { path: "README.md", content: b64("artifact store\n"), encoding: "base64" },
              { path: "bin/run.sh", content: b64("#!/bin/sh\necho mesa\n"), encoding: "base64", mode: "100755" },
              { path: "link.txt", content: b64("README.md"), encoding: "base64", mode: "120000" },
              { path: "assets/data.bin", content: b64(new Uint8Array([0, 1, 2, 3])), encoding: "base64" },
            ],
          })
          await mesa.bookmarks.move({ repo: repo.name, bookmark: "main", change_id: initial.id })

          const root = await mesa.content.get({ repo: repo.name })
          expect(root.type).toBe("dir")
          if (root.type !== "dir") {
            throw new Error("Expected repository root to be returned as a directory.")
          }

          expect(root.entries.map((entry) => entry.path)).toEqual(
            expect.arrayContaining(["README.md", "assets", "bin", "link.txt"]),
          )

          const script = await mesa.content.get({ repo: repo.name, path: "bin/run.sh" })
          expect(script).toMatchObject({ type: "file", mode: "100755", path: "bin/run.sh" })

          const symlink = await mesa.content.get({ repo: repo.name, path: "link.txt" })
          expect(symlink).toMatchObject({ type: "symlink", mode: "120000", path: "link.txt" })

          const binary = await mesa.content.get({ repo: repo.name, path: "assets/data.bin" })
          expect(binary).toMatchObject({ type: "file", path: "assets/data.bin" })
          if (binary.type !== "file") {
            throw new Error("Expected assets/data.bin to be returned as a file.")
          }

          expect(Buffer.from(binary.content, "base64")).toEqual(Buffer.from([0, 1, 2, 3]))

          expect(await mesa.raw.bulkUpdateRepoTags({
            path: { org: "acme" },
            body: { repo_ids: [repo.id], action: "set", key: "env", value: "prod" },
          })).toEqual({ updated: 1 })
          expect((await mesa.repos.get({ repo: repo.name })).tags.env).toBe("prod")

          expect(await mesa.raw.bulkUpdateRepoTags({
            path: { org: "acme" },
            body: { repo_ids: [repo.id], action: "remove", key: "env" },
          })).toEqual({ updated: 1 })
          expect((await mesa.repos.get({ repo: repo.name })).tags.env).toBeUndefined()
        }),
      ),
      await captureCapability("versioned-storage-conflicts-and-diffs", async () =>
        withTestMesa(async ({ mesa }) => {
          const repo = await mesa.repos.create({ name: "merge-demo" })

          const initial = await mesa.changes.create({
            repo: repo.name,
            base_change_id: ROOT_CHANGE_ID,
            message: "Initial",
            files: [
              { path: "src/app.ts", content: b64("console.log('initial')\n"), encoding: "base64" },
            ],
          })

          await mesa.bookmarks.move({ repo: repo.name, bookmark: "main", change_id: initial.id })
          await mesa.bookmarks.create({ repo: repo.name, name: "feature", change_id: initial.id })

          const feature = await mesa.changes.create({
            repo: repo.name,
            base_change_id: initial.id,
            message: "Feature",
            files: [{ path: "src/app.ts", content: b64("console.log('feature')\n"), encoding: "base64" }],
          })
          await mesa.bookmarks.move({ repo: repo.name, bookmark: "feature", change_id: feature.id })

          const main = await mesa.changes.create({
            repo: repo.name,
            base_change_id: initial.id,
            message: "Main",
            files: [{ path: "src/app.ts", content: b64("console.log('main')\n"), encoding: "base64" }],
          })
          await mesa.bookmarks.move({ repo: repo.name, bookmark: "main", change_id: main.id })
          await mesa.bootstrapApiKey("bootstrap-token")

          const unifiedDiff = await mesa.handleRequest(new Request(
            `https://mesa.test/acme/${repo.name}/diff?base_change_id=${initial.id}&head_change_id=${main.id}`,
            {
              headers: {
                authorization: "Bearer bootstrap-token",
                accept: "text/plain",
              },
            },
          ))
          expect(unifiedDiff.status).toBe(200)
          expect(await unifiedDiff.text()).toContain("src/app.ts")

          await expect(
            mesa.bookmarks.merge({
              repo: repo.name,
              target: "main",
              source: "feature",
            }),
          ).rejects.toMatchObject({
            status: 409,
            code: "MERGE_CONFLICT",
          })

          const merged = await mesa.bookmarks.merge({
            repo: repo.name,
            target: "main",
            source: "feature",
            allow_conflicted: true,
          })

          const conflicted = await mesa.changes.get({ repo: repo.name, change_id: merged.change_id })
          expect(conflicted.is_conflicted).toBe(true)
          expect(conflicted.conflicts).toContain("src/app.ts")

          await expect(
            mesa.changes.patch({
              repo: repo.name,
              change_id: merged.change_id,
              files: [{ path: "src/app.ts", content: b64("console.log('ignored')\n"), encoding: "base64" }],
            }),
          ).rejects.toMatchObject({
            status: 409,
            code: "CONFLICTED_CHANGE",
          })

          const conflictsOnly = await mesa.diffs.get({
            repo: repo.name,
            base_change_id: initial.id,
            head_change_id: merged.change_id,
            conflicts: "only",
          })
          expect(conflictsOnly.entries).toEqual([])
          expect(conflictsOnly.conflicted_entries.map((entry) => entry.path)).toContain("src/app.ts")

          const resolved = await mesa.changes.patch({
            repo: repo.name,
            change_id: merged.change_id,
            message: "Resolve merge",
            resolutions: [{ path: "src/app.ts", content: b64("console.log('resolved')\n"), encoding: "base64" }],
          })
          expect(resolved.is_conflicted).toBe(false)
          expect((await mesa.changes.get({ repo: repo.name, change_id: merged.change_id })).conflicts).toEqual([])
        }),
      ),
      await captureCapability("http-content-json-and-octet-stream", async () =>
        withTestMesa(async ({ mesa }) => {
          await mesa.bootstrapApiKey("bootstrap-token")
          const repo = await mesa.repos.create({ name: "http-content" })
          const initial = await mesa.changes.create({
            repo: repo.name,
            base_change_id: ROOT_CHANGE_ID,
            message: "Seed content",
            files: [{ path: "README.md", content: b64("http bytes\n"), encoding: "base64" }],
          })
          await mesa.bookmarks.move({ repo: repo.name, bookmark: "main", change_id: initial.id })

          const directory = await invokeJson(mesa, new Request("https://mesa.test/acme/http-content/content", {
            headers: { authorization: "Bearer bootstrap-token" },
          }))
          expect(directory.response.status).toBe(200)
          expect(directory.body).toMatchObject({ type: "dir" })

          const fileBytes = await mesa.handleRequest(new Request("https://mesa.test/acme/http-content/content?path=README.md", {
            headers: {
              authorization: "Bearer bootstrap-token",
              accept: "application/octet-stream",
            },
          }))
          expect(fileBytes.status).toBe(200)
          expect(await fileBytes.text()).toBe("http bytes\n")

          const dirBytes = await mesa.handleRequest(new Request("https://mesa.test/acme/http-content/content", {
            headers: {
              authorization: "Bearer bootstrap-token",
              accept: "application/octet-stream",
            },
          }))
          expect(dirBytes.status).toBe(406)
        }),
      ),
      await captureCapability("auth-scoped-keys", async () =>
        withTestMesa(async ({ mesa }) => {
          await mesa.bootstrapApiKey("bootstrap-token")

          const repoA = await mesa.repos.create({ name: "scope-a" })
          const repoB = await mesa.repos.create({ name: "scope-b" })
          const scoped = await mesa.apiKeys.create({
            name: "repo-a-read",
            scopes: ["read"],
            repo_ids: [repoA.id],
          })
          const expired = await mesa.apiKeys.create({
            name: "expired-read",
            scopes: ["read"],
            expires_in_seconds: -60,
          })
          const revoked = await mesa.apiKeys.create({
            name: "revoked-read",
            scopes: ["read"],
          })
          await mesa.apiKeys.revoke({ id: revoked.id })

          const whoami = await invokeJson(mesa, new Request("https://mesa.test/whoami", {
            headers: { authorization: `Bearer ${scoped.key}` },
          }))
          expect(whoami.response.status).toBe(200)
          expect(whoami.body).toMatchObject({
            org: { slug: "acme" },
            scopes: ["read"],
          })

          const allowed = await mesa.handleRequest(new Request(`https://mesa.test/acme/${repoA.name}`, {
            headers: { authorization: `Bearer ${scoped.key}` },
          }))
          expect(allowed.status).toBe(200)

          const forbiddenRepo = await mesa.handleRequest(new Request(`https://mesa.test/acme/${repoB.name}`, {
            headers: { authorization: `Bearer ${scoped.key}` },
          }))
          expect(forbiddenRepo.status).toBe(403)

          const forbiddenWrite = await mesa.handleRequest(new Request("https://mesa.test/acme/repos", {
            method: "POST",
            headers: {
              authorization: `Bearer ${scoped.key}`,
              "content-type": "application/json",
            },
            body: JSON.stringify({ name: "forbidden" }),
          }))
          expect(forbiddenWrite.status).toBe(403)

          const expiredResponse = await mesa.handleRequest(new Request(`https://mesa.test/acme/${repoA.name}`, {
            headers: { authorization: `Bearer ${expired.key}` },
          }))
          expect(expiredResponse.status).toBe(401)

          const revokedResponse = await mesa.handleRequest(new Request(`https://mesa.test/acme/${repoA.name}`, {
            headers: { authorization: `Bearer ${revoked.key}` },
          }))
          expect(revokedResponse.status).toBe(401)
        }),
      ),
      await captureCapability("webhooks-signed-delivery-and-receive", async () =>
        withTestMesa(async ({ mesa, fetch }) => {
          const repo = await mesa.repos.create({ name: "hooks-demo" })
          await mesa.webhookTargets.create({
            name: "deliveries",
            url: "https://hooks.test/mesa",
            events: ["repo.updated", "push"],
            repo_ids: [repo.id],
          })

          fetch.mockClear()
          const updated = await mesa.repos.update({
            repo: repo.name,
            tags: { tier: "core" },
          })
          expect(updated.tags.tier).toBe("core")
          expect(fetch).toHaveBeenCalledTimes(1)
          expect(fetch).toHaveBeenCalledWith(
            "https://hooks.test/mesa",
            expect.objectContaining({
              method: "POST",
              headers: expect.objectContaining({
                [SIGNATURE_HEADER]: expect.any(String),
              }),
            }),
          )

          const pushHandler = vi.fn()
          mesa.webhooks.on("push", pushHandler)
          await tick()

          const event = {
            id: "evt-1",
            occurred_at: "2026-05-01T00:00:00.000Z",
            organization: {
              id: "org-1",
              slug: "acme",
              name: "Acme",
            },
            repository: null,
            type: "push" as const,
            data: {
              updates: [],
              reconciliation: {
                reconciled_commit_count: 0,
                touched_change_count: 0,
                changes_created_count: 0,
                evolog_inserted_count: 0,
                invalid_change_id_header_count: 0,
                dirty_change_skip_count: 0,
              },
            },
          }

          const rawBody = JSON.stringify(event)
          const timestamp = Math.floor(Date.now() / 1000)
          await mesa.webhooks.receive(new Request("https://mesa.test/webhooks", {
            method: "POST",
            headers: {
              [SIGNATURE_HEADER]: sign("whsec_local_test", timestamp, rawBody),
            },
            body: rawBody,
          }))
          expect(pushHandler).toHaveBeenCalledTimes(1)

          fetch.mockResolvedValueOnce(new Response("downstream unavailable", { status: 503 }))
          const failedDelivery = await mesa.repos.update({
            repo: repo.name,
            tags: { tier: "edge" },
          })
          expect(failedDelivery.tags.tier).toBe("edge")
        }),
      ),
      await captureCapability("filesystem-canonical-paths-and-bash", async () =>
        withTestMesa(async ({ mesa }) => {
          const repo = await mesa.repos.create({ name: "workspace" })
          const initial = await mesa.changes.create({
            repo: repo.name,
            base_change_id: ROOT_CHANGE_ID,
            message: "Seed workspace",
            files: [{ path: "README.md", content: b64("mesa fs\n"), encoding: "base64" }],
          })
          await mesa.bookmarks.move({ repo: repo.name, bookmark: "main", change_id: initial.id })

          const mounted = await mesa.fs.mount({
            mode: "rw",
            repos: [{ name: repo.name, bookmark: "main" }],
          })
          const repoRoot = `/acme/${repo.name}`

          expect(await mounted.readdir("/")).toEqual(["acme"])
          expect(await mounted.readdir("/acme")).toEqual([repo.name])
          expect(await mounted.readFile(`${repoRoot}/README.md`)).toBe("mesa fs\n")
          expect(await mounted.readFile(`/${repo.name}/README.md`)).toBe("mesa fs\n")

          const pwd = await mounted.bash({ cwd: repoRoot }).exec("pwd")
          expect(pwd.stdout.trim()).toBe(repoRoot)

          const cat = await mounted.bash({ cwd: repoRoot }).exec("cat README.md")
          expect(cat.stdout).toBe("mesa fs\n")

          await mounted.writeFile(`${repoRoot}/docs/guide.md`, "guide\n")
          await mounted.bookmark.create({ repo: repo.name, name: "session" })
          const sessionBookmark = (await mesa.bookmarks.list({ repo: repo.name })).bookmarks.find((bookmark) => bookmark.name === "session")
          expect(sessionBookmark).toBeDefined()

          const saved = await mesa.content.get({
            repo: repo.name,
            change_id: sessionBookmark?.change_id,
            path: "docs/guide.md",
          })
          expect(saved).toMatchObject({ type: "file", path: "docs/guide.md" })
        }),
      ),
      await captureCapability("filesystem-readonly-and-explicit-scope", async () =>
        withTestMesa(async ({ mesa }) => {
          const visible = await mesa.repos.create({ name: "visible-repo" })
          const hidden = await mesa.repos.create({ name: "hidden-repo" })

          const visibleSeed = await mesa.changes.create({
            repo: visible.name,
            base_change_id: ROOT_CHANGE_ID,
            message: "Seed visible repo",
            files: [{ path: "README.md", content: b64("visible\n"), encoding: "base64" }],
          })
          await mesa.bookmarks.move({ repo: visible.name, bookmark: "main", change_id: visibleSeed.id })

          const hiddenSeed = await mesa.changes.create({
            repo: hidden.name,
            base_change_id: ROOT_CHANGE_ID,
            message: "Seed hidden repo",
            files: [{ path: "README.md", content: b64("hidden\n"), encoding: "base64" }],
          })
          await mesa.bookmarks.move({ repo: hidden.name, bookmark: "main", change_id: hiddenSeed.id })

          const mounted = await mesa.fs.mount({
            mode: "ro",
            repos: [{ name: visible.name, bookmark: "main" }],
          })

          expect(await mounted.readdir("/acme")).toEqual([visible.name])
          expect(await mounted.exists(`/acme/${hidden.name}/README.md`)).toBe(false)
          await expect(mounted.writeFile(`/acme/${visible.name}/blocked.txt`, "x")).rejects.toMatchObject({ code: "EROFS" })
        }),
      ),
    ]

    const scorecard = scoreProductCompatibility(results)
    emitProductCompatibilityReport(scorecard)
    expect(scorecard.percent, formatProductCompatibility(scorecard)).toBe(100)
  })
})
