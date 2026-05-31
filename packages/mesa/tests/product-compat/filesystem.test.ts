import { ROOT_CHANGE_ID } from "../../src/types.js"
import { b64, withTestMesa } from "./helpers.js"

describe("Mesa product-compatible filesystem paths", () => {
  it("treats org-prefixed paths as canonical while preserving legacy repo aliases", async () =>
    withTestMesa(async ({ mesa }) => {
      const repo = await mesa.repos.create({ name: "alias-demo" })
      const initial = await mesa.changes.create({
        repo: repo.name,
        base_change_id: ROOT_CHANGE_ID,
        message: "Seed alias demo",
        files: [{ path: "README.md", content: b64("alias demo\n"), encoding: "base64" }],
      })
      await mesa.bookmarks.move({ repo: repo.name, bookmark: "main", change_id: initial.id })

      const mounted = await mesa.fs.mount({
        mode: "rw",
        repos: [{ name: repo.name, bookmark: "main" }],
      })
      const canonicalPath = `/acme/${repo.name}/README.md`
      const legacyPath = `/${repo.name}/README.md`

      expect(await mounted.readFile(canonicalPath)).toBe("alias demo\n")
      expect(await mounted.readFile(legacyPath)).toBe("alias demo\n")
      expect(await mounted.realpath(legacyPath)).toBe(canonicalPath)
      expect(mounted.getAllPaths()).toEqual(expect.arrayContaining([
        "/",
        "/acme",
        `/acme/${repo.name}`,
        canonicalPath,
      ]))
      expect(mounted.getAllPaths()).not.toContain(legacyPath)
    }))

  it("exposes / and /<org> as directories and protects them from destructive writes", async () =>
    withTestMesa(async ({ mesa }) => {
      const repo = await mesa.repos.create({ name: "root-guards" })
      const initial = await mesa.changes.create({
        repo: repo.name,
        base_change_id: ROOT_CHANGE_ID,
        message: "Seed root guards",
        files: [{ path: "README.md", content: b64("root guards\n"), encoding: "base64" }],
      })
      await mesa.bookmarks.move({ repo: repo.name, bookmark: "main", change_id: initial.id })

      const mounted = await mesa.fs.mount({
        mode: "rw",
        repos: [{ name: repo.name, bookmark: "main" }],
      })

      expect((await mounted.stat("/")).isDirectory).toBe(true)
      expect((await mounted.stat("/acme")).isDirectory).toBe(true)
      await expect(mounted.rm("/acme", { recursive: true })).rejects.toMatchObject({ code: "EPERM" })
      await expect(mounted.writeFile("/acme", "nope")).rejects.toMatchObject({ code: "EISDIR" })
    }))

  it("rejects writes against paths outside the mounted repo namespace", async () =>
    withTestMesa(async ({ mesa }) => {
      const repo = await mesa.repos.create({ name: "missing-paths" })
      const initial = await mesa.changes.create({
        repo: repo.name,
        base_change_id: ROOT_CHANGE_ID,
        message: "Seed missing paths",
        files: [{ path: "README.md", content: b64("missing paths\n"), encoding: "base64" }],
      })
      await mesa.bookmarks.move({ repo: repo.name, bookmark: "main", change_id: initial.id })

      const mounted = await mesa.fs.mount({
        mode: "rw",
        repos: [{ name: repo.name, bookmark: "main" }],
      })

      await expect(mounted.mkdir("/missing-org/repo/docs", { recursive: true })).rejects.toMatchObject({ code: "ENOENT" })
      await expect(mounted.appendFile("/missing-org/repo.txt", "x")).rejects.toMatchObject({ code: "ENOENT" })
      await expect(mounted.rm("/missing-org/repo.txt")).rejects.toMatchObject({ code: "ENOENT" })
      await expect(mounted.chmod("/missing-org/repo.txt", 0o644)).rejects.toMatchObject({ code: "ENOENT" })
      await expect(mounted.symlink("README.md", "/missing-org/link.txt")).rejects.toMatchObject({ code: "ENOENT" })
      await expect(mounted.utimes("/missing-org/repo.txt", new Date(), new Date())).rejects.toMatchObject({ code: "ENOENT" })
    }))
})
