import { Mesa } from "../src/mesa.js"
import { MesaFileSystem } from "../src/filesystem.js"
import { InvalidApiUrlError, MissingApiKeyError } from "../src/errors.js"
import { ROOT_CHANGE_ID } from "../src/types.js"
import { SIGNATURE_HEADER, sign } from "../src/engine.js"
import { createTestMesa } from "./helpers.js"

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))
const b64 = (value: string) => Buffer.from(value).toString("base64")

describe("Mesa integration", () => {
  it("manages api keys, authentication, and inbound webhooks", async () => {
    const { mesa, close } = await createTestMesa()

    try {
      const bootstrap = await mesa.bootstrapApiKey("bootstrap-token")
      expect(bootstrap?.key).toBe("bootstrap-token")
      expect(await mesa.bootstrapApiKey("second-token")).toBeNull()

      const bootstrapContext = await mesa.authenticate("acme", "bootstrap-token")
      expect(bootstrapContext.keyName).toBe("bootstrap")
      expect(bootstrapContext.scopes).toContain("admin")

      const repo = await mesa.repos.create({ name: "auth-repo" })
      const scoped = await mesa.apiKeys.create({
        name: "scoped-read",
        scopes: ["read"],
        repo_ids: [repo.id],
        tags: { kind: "scoped" },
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

      expect(await mesa.apiKeys.revoke({ id: revoked.id })).toEqual({ success: true })
      expect(
        await mesa.raw.updateApiKey({
          path: { org: "acme", id: scoped.id },
          body: { tags: { kind: null, team: "platform" } },
        }),
      ).toEqual({
        tags: { team: "platform" },
      })

      const allKeys = await mesa.apiKeys.list({ status: "all" })
      expect(allKeys.api_keys.length).toBeGreaterThanOrEqual(4)

      const filteredKeys = await mesa.apiKeys.list({
        status: "active",
        scope: "read",
        repo_id: repo.id,
        query: "scoped",
      })
      expect(filteredKeys.api_keys.map((key) => key.id)).toContain(scoped.id)
      expect((await mesa.authenticate("acme", scoped.key)).repoIds).toEqual([repo.id])

      await expect(mesa.authenticate("acme", "nope")).rejects.toMatchObject({
        status: 401,
        code: "UNAUTHORIZED",
      })
      await expect(mesa.authenticate("acme", expired.key)).rejects.toMatchObject({
        status: 401,
        code: "UNAUTHORIZED",
      })
      await expect(mesa.authenticate("acme", revoked.key)).rejects.toMatchObject({
        status: 401,
        code: "UNAUTHORIZED",
      })

      const pushHandler = vi.fn()
      mesa.webhooks.on(["push"], pushHandler)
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

      await mesa.webhooks.receive(
        new Request("https://mesa.test/webhooks", {
          method: "POST",
          headers: {
            [SIGNATURE_HEADER]: sign("whsec_local_test", timestamp, rawBody),
          },
          body: rawBody,
        }),
      )
      expect(pushHandler).toHaveBeenCalledTimes(1)

      const engine = await (mesa as unknown as { enginePromise: Promise<{ verifyWebhookSignature(secret: string, header: string, rawBody: string): void }> }).enginePromise
      expect(() => engine.verifyWebhookSignature("whsec_local_test", "t=bad,sha256=abc", rawBody)).toThrow("Malformed webhook signature.")
      expect(() => engine.verifyWebhookSignature("whsec_local_test", sign("whsec_local_test", 1, rawBody), rawBody)).toThrow(
        "Webhook timestamp is outside the allowed window.",
      )

      const noSecret = await createTestMesa({ webhookSecret: undefined })
      try {
        await expect(
          noSecret.mesa.webhooks.receive(
            new Request("https://mesa.test/webhooks", {
              method: "POST",
              body: rawBody,
            }),
          ),
        ).rejects.toThrow("Missing webhook secret")
      } finally {
        await noSecret.close()
      }
    } finally {
      await close()
    }
  })

  it("handles repositories, changes, bookmarks, diffs, and webhook targets end to end", async () => {
    const { mesa, fetch, close } = await createTestMesa()

    try {
      const repo = await mesa.repos.create({
        name: "demo",
        tags: { team: "platform" },
      })

      const initial = await mesa.changes.create({
        repo: repo.name,
        base_change_id: ROOT_CHANGE_ID,
        message: "Initial import",
        files: [
          { path: "README.md", content: b64("hello mesa\n"), encoding: "base64" },
          { path: "src/app.ts", content: b64("console.log('initial')\n"), encoding: "base64" },
          { path: "bin/run.sh", content: b64("#!/bin/sh\necho mesa\n"), encoding: "base64", mode: "100755" },
          { path: "link.txt", content: b64("README.md"), encoding: "base64", mode: "120000" },
          { path: "assets/binary.bin", content: Buffer.from([0, 1, 2, 3]).toString("base64"), encoding: "base64" },
        ],
      })

      expect(await mesa.bookmarks.move({ repo: repo.name, bookmark: "main", change_id: initial.id })).toMatchObject({
        change_id: initial.id,
        from_change_id: ROOT_CHANGE_ID,
      })
      await mesa.bookmarks.create({ repo: repo.name, name: "feature", change_id: initial.id })
      await mesa.bookmarks.create({ repo: repo.name, name: "release", change_id: initial.id })

      const target = await mesa.webhookTargets.create({
        name: "deliveries",
        url: "https://hooks.test/mesa",
        events: ["repo.updated", "bookmark.merged", "change.evolved"],
        repo_ids: [repo.id],
      })

      const listedTargets = await mesa.webhookTargets.list()
      expect(listedTargets.webhook_targets[0]).toEqual(
        expect.objectContaining({
          id: target.id,
          url: "https://hooks.test/mesa",
        }),
      )
      expect(await mesa.raw.getWebhookTarget({ path: { org: "acme", webhookTargetId: target.id } })).toEqual(
        expect.objectContaining({
          id: target.id,
          url: "https://hooks.test/mesa",
        }),
      )

      const repoUpdated = vi.fn()
      mesa.webhooks.on("repo.updated", repoUpdated)
      await tick()

      fetch.mockClear()
      const updatedRepo = await mesa.repos.update({
        repo: repo.name,
        name: "demo-app",
        default_bookmark: "release",
        tags: {
          team: null,
          tier: "core",
        },
      })
      expect(updatedRepo).toMatchObject({
        name: "demo-app",
        default_bookmark: "release",
        tags: { tier: "core" },
      })
      expect(repoUpdated).toHaveBeenCalledTimes(1)
      expect(fetch).toHaveBeenCalledTimes(1)
      expect(fetch).toHaveBeenCalledWith(
        "https://hooks.test/mesa",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({
            "content-type": "application/json",
            "user-agent": "mesa-tests",
            [SIGNATURE_HEADER]: expect.any(String),
          }),
        }),
      )

      const repoName = updatedRepo.name
      expect((await mesa.repos.list({ tags: "tier=core" })).repos.map((entry) => entry.name)).toContain(repoName)
      expect(await mesa.raw.bulkUpdateRepoTags({
        path: { org: "acme" },
        body: { repo_ids: [repo.id], action: "set", key: "env", value: "prod" },
      })).toEqual({ updated: 1 })
      expect((await mesa.repos.get({ repo: repoName })).tags.env).toBe("prod")
      expect(await mesa.raw.bulkUpdateRepoTags({
        path: { org: "acme" },
        body: { repo_ids: [repo.id], action: "remove", key: "env" },
      })).toEqual({ updated: 1 })
      await expect(
        mesa.raw.bulkUpdateRepoTags({
          path: { org: "acme" },
          body: { repo_ids: [repo.id], action: "set", key: "env" },
        }),
      ).rejects.toMatchObject({
        status: 400,
        code: "INVALID_REQUEST",
      })

      const root = await mesa.content.get({ repo: repoName })
      expect(root.type).toBe("dir")
      expect(root.entries.map((entry) => entry.path)).toEqual(expect.arrayContaining(["README.md", "assets", "bin", "link.txt", "src"]))

      const file = await mesa.content.get({ repo: repoName, path: "src/app.ts" })
      expect(file.type).toBe("file")
      if (file.type === "file") {
        expect(Buffer.from(file.content, "base64").toString("utf8")).toBe("console.log('initial')\n")
      }

      const symlink = await mesa.content.get({ repo: repoName, path: "link.txt" })
      expect(symlink.type).toBe("symlink")
      await expect(mesa.content.get({ repo: repoName, path: "missing.txt" })).rejects.toMatchObject({
        status: 404,
        code: "NOT_FOUND",
      })

      const initialDiff = await mesa.diffs.get({
        repo: repoName,
        base_change_id: ROOT_CHANGE_ID,
        head_change_id: initial.id,
      })
      expect(initialDiff.entries.find((entry) => entry.path === "assets/binary.bin")?.omitted_reason).toBe("binary")
      expect(initialDiff.entries.some((entry) => entry.path === "src/app.ts")).toBe(true)

      const featureChange = await mesa.changes.create({
        repo: repoName,
        base_change_id: initial.id,
        message: "Feature branch",
        files: [{ path: "src/app.ts", content: b64("console.log('feature')\n"), encoding: "base64" }],
      })
      await mesa.bookmarks.move({ repo: repoName, bookmark: "feature", change_id: featureChange.id })

      const mainChange = await mesa.changes.create({
        repo: repoName,
        base_change_id: initial.id,
        message: "Main branch",
        files: [{ path: "src/app.ts", content: b64("console.log('main')\n"), encoding: "base64" }],
      })
      expect(await mesa.bookmarks.move({ repo: repoName, bookmark: "main", change_id: mainChange.id })).toMatchObject({
        change_id: mainChange.id,
        from_change_id: initial.id,
      })

      await expect(
        mesa.bookmarks.merge({
          repo: repoName,
          target: "main",
          source: "feature",
        }),
      ).rejects.toMatchObject({
        status: 409,
        code: "MERGE_CONFLICT",
      })

      const merged = await mesa.bookmarks.merge({
        repo: repoName,
        target: "main",
        source: "feature",
        allow_conflicted: true,
        delete_source: true,
      })
      const conflicted = await mesa.changes.get({ repo: repoName, change_id: merged.change_id })
      expect(conflicted.is_conflicted).toBe(true)
      expect(conflicted.conflicts).toContain("src/app.ts")

      const conflictsOnly = await mesa.diffs.get({
        repo: repoName,
        base_change_id: initial.id,
        head_change_id: merged.change_id,
        conflicts: "only",
      })
      expect(conflictsOnly.entries).toEqual([])
      expect(conflictsOnly.conflicted_entries.map((entry) => entry.path)).toContain("src/app.ts")

      const excludeConflicts = await mesa.diffs.get({
        repo: repoName,
        base_change_id: initial.id,
        head_change_id: merged.change_id,
        conflicts: "exclude",
      })
      expect(excludeConflicts.conflicted_entries).toEqual([])

      const changeEvolved = vi.fn()
      mesa.webhooks.on("change.evolved", changeEvolved)
      await tick()

      const resolved = await mesa.changes.patch({
        repo: repoName,
        change_id: merged.change_id,
        message: "Resolved merge",
        resolutions: [{ path: "src/app.ts", content: b64("console.log('resolved')\n"), encoding: "base64" }],
      })
      expect(resolved.is_conflicted).toBe(false)
      expect(changeEvolved).toHaveBeenCalledTimes(1)
      expect((await mesa.changes.get({ repo: repoName, change_id: merged.change_id })).conflicts).toEqual([])

      expect((await mesa.changes.list({ repo: repoName, bookmark: "main", limit: 1 })).changes).toHaveLength(1)
      expect((await mesa.bookmarks.list({ repo: repoName })).bookmarks.map((bookmark) => bookmark.name)).not.toContain("feature")

      await mesa.bookmarks.create({ repo: repoName, name: "temp", change_id: resolved.id })
      expect(await mesa.bookmarks.delete({ repo: repoName, bookmark: "temp" })).toEqual({ success: true })
      await expect(mesa.bookmarks.delete({ repo: repoName, bookmark: "release" })).rejects.toMatchObject({
        status: 409,
        code: "CONFLICT",
      })

      expect(
        await mesa.webhookTargets.update({
          webhookTargetId: target.id,
          name: null,
          repo_ids: null,
        }),
      ).toEqual(
        expect.objectContaining({
          id: target.id,
          name: null,
          repo_ids: null,
        }),
      )
      expect(await mesa.webhookTargets.delete({ webhookTargetId: target.id })).toEqual({ success: true })

      expect(await mesa.repos.delete({ repo: repoName })).toEqual({ success: true })
      await expect(mesa.repos.get({ repo: repoName })).rejects.toMatchObject({
        status: 404,
        code: "NOT_FOUND",
      })
    } finally {
      await close()
    }
  })

  it("mounts repositories as a writable filesystem and syncs local changes", async () => {
    const { mesa, close } = await createTestMesa()

    try {
      const repo = await mesa.repos.create({ name: "fs-demo" })
      const initial = await mesa.changes.create({
        repo: repo.name,
        base_change_id: ROOT_CHANGE_ID,
        message: "FS seed",
        files: [{ path: "README.md", content: b64("mesa fs\n"), encoding: "base64" }],
      })
      await mesa.bookmarks.move({ repo: repo.name, bookmark: "main", change_id: initial.id })

      const mounted = await mesa.fs.mount({
        mode: "rw",
        repos: [{ name: repo.name, bookmark: "main" }],
      })
      const repoRoot = "/acme/fs-demo"
      const legacyRepoRoot = "/fs-demo"

      expect(await mounted.exists(`${repoRoot}/README.md`)).toBe(true)
      expect(await mounted.exists(`${repoRoot}/missing.txt`)).toBe(false)
      expect(await mounted.readFile(`${repoRoot}/README.md`)).toBe("mesa fs\n")
      expect(await mounted.readFile(`${legacyRepoRoot}/README.md`)).toBe("mesa fs\n")
      expect(Buffer.from(await mounted.readFileBuffer(`${repoRoot}/README.md`)).toString("utf8")).toBe("mesa fs\n")
      expect((await mounted.stat("/")).isDirectory).toBe(true)
      expect((await mounted.stat("/acme")).isDirectory).toBe(true)
      expect((await mounted.lstat(`${repoRoot}/README.md`)).isFile).toBe(true)
      expect(await mounted.readdir("/")).toEqual(["acme"])
      expect(await mounted.readdir("/acme")).toEqual(["fs-demo"])
      expect((await mounted.readdirWithFileTypes("/")).map((entry) => entry.name)).toEqual(["acme"])

      await mounted.mkdir(`${repoRoot}/docs`, { recursive: true })
      await mounted.writeFile(`${repoRoot}/docs/guide.md`, "guide\n")
      await mounted.appendFile(`${repoRoot}/docs/guide.md`, "more\n")
      await mounted.symlink("../README.md", `${repoRoot}/docs/readme-link`)
      await mounted.chmod(`${repoRoot}/docs/guide.md`, 0o755)
      await mounted.utimes(`${repoRoot}/docs/guide.md`, new Date(), new Date())
      await mounted.cp(`${repoRoot}/docs/guide.md`, `${repoRoot}/docs/guide-copy.md`, { recursive: false })
      await mounted.link(`${repoRoot}/docs/guide-copy.md`, `${repoRoot}/docs/guide-hardlink.md`)
      await mounted.mv(`${repoRoot}/docs/guide-copy.md`, `${repoRoot}/docs/guide-moved.md`)
      await mounted.rm(`${repoRoot}/docs/guide-hardlink.md`)

      expect(await mounted.readlink(`${repoRoot}/docs/readme-link`)).toBe("../README.md")
      expect(await mounted.realpath(`${repoRoot}/docs/readme-link`)).toBe(`${repoRoot}/README.md`)
      expect(mounted.resolvePath(`${repoRoot}/docs`, "../README.md")).toBe(`${repoRoot}/README.md`)
      expect(mounted.getAllPaths()).toEqual(
        expect.arrayContaining([
          "/",
          "/acme",
          repoRoot,
          `${repoRoot}/docs`,
          `${repoRoot}/docs/guide.md`,
          `${repoRoot}/docs/guide-moved.md`,
          `${repoRoot}/docs/readme-link`,
        ]),
      )

      await mounted.bookmark.create({ repo: "fs-demo", name: "session" })
      const sessionBookmark = (await mesa.bookmarks.list({ repo: "fs-demo" })).bookmarks.find((bookmark) => bookmark.name === "session")
      expect(sessionBookmark).toBeDefined()
      expect(
        await mesa.content.get({
          repo: "fs-demo",
          change_id: sessionBookmark?.change_id,
          path: "docs/guide.md",
        }),
      ).toMatchObject({
        type: "file",
        path: "docs/guide.md",
      })

      expect((await mounted.change.list({ repo: "fs-demo", limit: 1 }))[0]).toHaveProperty("changeId")
      const fork = await mounted.change.new({ repo: "fs-demo", bookmark: "main" })
      await mounted.change.edit({ repo: "fs-demo", changeId: fork.changeOid })
      await mounted.bookmark.create({ repo: "fs-demo", name: "fs-bookmark" })
      await mounted.bookmark.move({ repo: "fs-demo", name: "fs-bookmark", changeId: fork.changeOid })
      expect(await mounted.bookmark.list({ repo: "fs-demo" })).toEqual(expect.arrayContaining(["fs-bookmark", "main", "session"]))
      expect(mounted.bash({ cwd: repoRoot })).toBeDefined()

      await expect(mounted.writeFile("/", "nope")).rejects.toMatchObject({ code: "EISDIR" })
      await expect(mounted.rm("/", { recursive: true })).rejects.toMatchObject({ code: "EPERM" })

      const readOnly = await mesa.fs.mount({
        mode: "ro",
        repos: [{ name: repo.name, bookmark: "main" }],
      })
      await expect(readOnly.writeFile(`${repoRoot}/blocked.txt`, "x")).rejects.toMatchObject({ code: "EROFS" })
    } finally {
      await close()
    }
  })

  it("validates filesystem configuration eagerly", () => {
    expect(() =>
      MesaFileSystem.create({
        org: "acme",
        apiKey: "",
        apiBaseUrl: "https://mesa.test",
        repos: [{ name: "demo" }],
      }),
    ).toThrow(MissingApiKeyError)

    expect(() =>
      MesaFileSystem.create({
        org: "acme",
        apiKey: "token",
        apiBaseUrl: undefined,
        repos: [{ name: "demo" }],
      }),
    ).toThrow(InvalidApiUrlError)

    expect(
      () =>
        new Mesa({
          org: "acme",
          storage: {
            provider: "s3",
            bucket: "",
          },
        }),
    ).toThrow("Mesa requires `storage.bucket` or MESA_S3_BUCKET.")
  })
})
