import os from "node:os"
import path from "node:path"
import { mkdtemp, rm } from "node:fs/promises"
import { Mesa } from "../src/mesa.js"
import { ROOT_CHANGE_ID } from "../src/types.js"
import { createTestMesa } from "./helpers.js"

const b64 = (value: string) => Buffer.from(value).toString("base64")

describe("Mesa and engine edge cases", () => {
  it("uses environment defaults and wrapper helpers", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "mesa-env-tests-"))
    vi.stubEnv("MESA_S3_BUCKET", "env-bucket")
    vi.stubEnv("MESA_DB_URL", `file:${path.join(tempDir, "metadata.sqlite")}`)
    vi.stubEnv("MESA_PUBLIC_BASE_URL", "https://env.mesa.test")
    vi.stubEnv("MESA_DEFAULT_ORG", "env-org")

    const mesa = new Mesa()

    try {
      expect(mesa.apiUrl).toBe("https://env.mesa.test")
      expect(mesa.vcsUrl).toBe("https://env.mesa.test")
      expect(await mesa.resolveOrg()).toBe("env-org")

      expect(await mesa.whoami()).toMatchObject({
        org: { slug: "env-org" },
        scopes: ["admin"],
      })
      expect(await mesa.org.get()).toHaveProperty("num_repos", 0)

      const repo = await mesa.repos.create({ name: "env-repo" })
      const change = await mesa.changes.create({
        repo: repo.name,
        base_change_id: ROOT_CHANGE_ID,
        message: "env change",
        files: [{ path: "env.txt", content: b64("env\n"), encoding: "base64" }],
      })

      const target = await mesa.webhookTargets.create({ url: "https://hooks.test/env" })
      const engine = await (mesa as unknown as { enginePromise: Promise<{ adminContext(org?: string): unknown; publicBaseUrl?: string; close(): Promise<void> }> }).enginePromise
      const admin = engine.adminContext("env-org")

      expect(engine.publicBaseUrl).toBe("https://env.mesa.test")
      expect(await mesa.engineWhoami(admin as never)).toMatchObject({ org: { slug: "env-org" } })
      expect(await mesa.engineGetOrg(admin as never, "env-org")).toHaveProperty("num_repos", 1)
      expect(await mesa.engineGetWebhookTarget(admin as never, "env-org", target.id)).toMatchObject({ id: target.id })
      expect(
        await mesa.engineGetUnifiedDiff(admin as never, "env-org", repo.name, {
          base_change_id: ROOT_CHANGE_ID,
          head_change_id: change.id,
        }),
      ).toContain("env.txt")
      expect((await mesa.handleRequest(new Request("https://env.mesa.test/health"))).status).toBe(200)
    } finally {
      const engine = await (mesa as unknown as { enginePromise: Promise<{ close(): Promise<void> }> }).enginePromise
      await engine.close()
      await rm(tempDir, { recursive: true, force: true })
    }
  })

  it("covers engine permission and not-found branches", async () => {
    const { mesa, close } = await createTestMesa()

    try {
      const readKey = await mesa.apiKeys.create({ name: "read-only", scopes: ["read"] })
      const readContext = await mesa.authenticate("acme", readKey.key)
      const engine = await (mesa as unknown as { enginePromise: Promise<{ listApiKeys(...args: unknown[]): Promise<unknown>; createRepo(...args: unknown[]): Promise<unknown>; getOrg(...args: unknown[]): Promise<unknown>; receive(request: Request): Promise<void> }> }).enginePromise

      await expect(engine.listApiKeys(readContext as never, "acme")).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" })
      await expect(engine.createRepo(readContext as never, { org: "acme", body: { name: "forbidden" } } as never)).rejects.toMatchObject({
        status: 403,
        code: "FORBIDDEN",
      })
      await expect(
        engine.getOrg({ ...readContext, org: "other", embedded: false } as never, "acme"),
      ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" })

      await mesa.repos.create({ name: "alpha" })
      await mesa.repos.create({ name: "beta" })
      await expect(mesa.repos.create({ name: "alpha" })).rejects.toMatchObject({ status: 409, code: "CONFLICT" })
      await expect(mesa.repos.update({ repo: "alpha", name: "beta" })).rejects.toMatchObject({ status: 409, code: "CONFLICT" })
      await expect(mesa.repos.update({ repo: "alpha", default_bookmark: "missing" })).rejects.toMatchObject({
        status: 404,
        code: "NOT_FOUND",
      })

      await expect(mesa.bookmarks.create({ repo: "alpha", name: "main", change_id: ROOT_CHANGE_ID })).rejects.toMatchObject({
        status: 409,
        code: "CONFLICT",
      })
      await expect(mesa.bookmarks.delete({ repo: "alpha", bookmark: "missing" })).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" })
      await expect(mesa.bookmarks.move({ repo: "alpha", bookmark: "missing", change_id: ROOT_CHANGE_ID })).rejects.toMatchObject({
        status: 404,
        code: "NOT_FOUND",
      })
      await expect(mesa.bookmarks.merge({ repo: "alpha", target: "main", source: "missing" })).rejects.toMatchObject({
        status: 404,
        code: "NOT_FOUND",
      })
      await expect(mesa.changes.list({ repo: "alpha", bookmark: "missing" })).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" })

      expect((await mesa.changes.get({ repo: "alpha", change_id: ROOT_CHANGE_ID })).id).toBe(ROOT_CHANGE_ID)

      const initial = await mesa.changes.create({
        repo: "alpha",
        base_change_id: ROOT_CHANGE_ID,
        message: "seed",
        files: [{ path: "file.txt", content: b64("alpha\n"), encoding: "base64" }],
      })
      await mesa.bookmarks.move({ repo: "alpha", bookmark: "main", change_id: initial.id })

      await expect(mesa.changes.get({ repo: "alpha", change_id: "missing-change" })).rejects.toMatchObject({
        status: 404,
        code: "NOT_FOUND",
      })
      await expect(
        mesa.changes.patch({ repo: "alpha", change_id: initial.id, base_commit_oid: "wrong-commit" }),
      ).rejects.toMatchObject({ status: 409, code: "CONFLICT" })

      await mesa.bookmarks.create({ repo: "alpha", name: "feature", change_id: initial.id })
      const feature = await mesa.changes.create({
        repo: "alpha",
        base_change_id: initial.id,
        message: "feature",
        files: [{ path: "file.txt", content: b64("feature\n"), encoding: "base64" }],
      })
      await mesa.bookmarks.move({ repo: "alpha", bookmark: "feature", change_id: feature.id })
      const main = await mesa.changes.create({
        repo: "alpha",
        base_change_id: initial.id,
        message: "main",
        files: [{ path: "file.txt", content: b64("main\n"), encoding: "base64" }],
      })
      await mesa.bookmarks.move({ repo: "alpha", bookmark: "main", change_id: main.id })
      const conflicted = await mesa.bookmarks.merge({
        repo: "alpha",
        target: "main",
        source: "feature",
        allow_conflicted: true,
      })

      await expect(
        mesa.changes.patch({
          repo: "alpha",
          change_id: conflicted.change_id,
          files: [{ path: "file.txt", content: b64("invalid\n"), encoding: "base64" }],
        }),
      ).rejects.toMatchObject({
        status: 409,
        code: "CONFLICTED_CHANGE",
      })

      await expect(mesa.raw.getWebhookTarget({ path: { org: "acme", webhookTargetId: "missing" } })).rejects.toMatchObject({
        status: 404,
        code: "NOT_FOUND",
      })
      await expect(mesa.webhookTargets.update({ webhookTargetId: "missing", name: "x" })).rejects.toMatchObject({
        status: 404,
        code: "NOT_FOUND",
      })
      await expect(mesa.webhookTargets.delete({ webhookTargetId: "missing" })).rejects.toMatchObject({
        status: 404,
        code: "NOT_FOUND",
      })

      await expect(
        engine.receive(
          new Request("https://mesa.test/webhooks", {
            method: "POST",
            body: "{}",
          }),
        ),
      ).rejects.toThrow("Missing webhook signature.")
    } finally {
      await close()
    }
  })

  it("records failed outbound webhook deliveries without throwing", async () => {
    const failingFetch = vi.fn(async () => {
      throw new Error("network down")
    })
    const { mesa, close } = await createTestMesa({ fetch: failingFetch })

    try {
      await mesa.webhookTargets.create({
        url: "https://hooks.test/fail",
        events: ["repo.created"],
      })

      await expect(mesa.repos.create({ name: "delivery-failure" })).resolves.toMatchObject({ name: "delivery-failure" })
      expect(failingFetch).toHaveBeenCalled()
    } finally {
      await close()
    }
  })
})
