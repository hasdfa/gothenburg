import os from "node:os"
import path from "node:path"
import { mkdtemp, rm } from "node:fs/promises"

describe("MetadataStore adapters", () => {
  it("supports sqlite null lookups for missing organizations", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "mesa-db-tests-"))

    try {
      const { MetadataStore } = await import("../src/database.js")
      const store = await MetadataStore.create({
        provider: "sqlite",
        url: `file:${path.join(tempDir, "metadata.sqlite")}`,
      })

      expect(await store.getOrg("missing-org")).toBeNull()
      expect(await store.countRepos("missing-org")).toBe(0)
      await store.close()
    } finally {
      await rm(tempDir, { recursive: true, force: true })
    }
  })

  it("adapts postgres queries with positional parameters", async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql.includes("mesa_orgs")) {
        return {
          rows: [{ slug: "acme", name: "Acme", created_at: "2026-05-01T00:00:00.000Z" }],
        }
      }

      if (sql.includes("mesa_repos")) {
        return {
          rows: [
            {
              id: "repo-1",
              org_slug: "acme",
              name: "demo",
              default_bookmark: "main",
              head_change_id: "c1",
              created_at: "2026-05-01T00:00:00.000Z",
              tags_json: { team: "platform" },
            },
          ],
        }
      }

      return { rows: [] }
    })
    const end = vi.fn(async () => undefined)
    const Pool = vi.fn().mockImplementation(function MockPool(this: { query: typeof query; end: typeof end }) {
      this.query = query
      this.end = end
    })

    vi.resetModules()
    vi.doMock("pg", () => ({ Pool }))
    vi.doMock("mysql2/promise", () => ({
      default: {
        createPool: vi.fn(),
      },
    }))

    const { MetadataStore } = await import("../src/database.js")
    const store = await MetadataStore.create({
      provider: "postgres",
      url: "postgres://mesa.test/db",
    })

    expect(Pool).toHaveBeenCalledWith({ connectionString: "postgres://mesa.test/db" })
    expect(await store.getOrg("acme")).toEqual({
      slug: "acme",
      name: "Acme",
      created_at: "2026-05-01T00:00:00.000Z",
    })
    expect(await store.listRepos("acme")).toEqual([
      expect.objectContaining({
        id: "repo-1",
        name: "demo",
        tags: { team: "platform" },
      }),
    ])

    expect(query.mock.calls.some(([sql]) => String(sql).includes("$1"))).toBe(true)
    await store.close()
    expect(end).toHaveBeenCalled()
    vi.resetModules()
  })

  it("adapts mysql queries through execute()", async () => {
    const execute = vi.fn(async (sql: string) => {
      if (sql.includes("mesa_orgs")) {
        return [[{ slug: "acme", name: "Acme", created_at: "2026-05-01T00:00:00.000Z" }]]
      }

      if (sql.includes("mesa_repos")) {
        return [
          [
            {
              id: "repo-1",
              org_slug: "acme",
              name: "demo",
              default_bookmark: "main",
              head_change_id: "c1",
              created_at: "2026-05-01T00:00:00.000Z",
              tags_json: { team: "platform" },
            },
          ],
        ]
      }

      return [[]]
    })
    const end = vi.fn(async () => undefined)
    const createPool = vi.fn(() => ({ execute, end }))

    vi.resetModules()
    vi.doMock("mysql2/promise", () => ({
      default: {
        createPool,
      },
    }))
    vi.doMock("pg", () => ({
      Pool: vi.fn(),
    }))

    const { MetadataStore } = await import("../src/database.js")
    const store = await MetadataStore.create({
      provider: "mysql",
      url: "mysql://mesa.test/db",
    })

    expect(createPool).toHaveBeenCalledWith({ uri: "mysql://mesa.test/db" })
    expect(await store.getOrg("acme")).toEqual({
      slug: "acme",
      name: "Acme",
      created_at: "2026-05-01T00:00:00.000Z",
    })
    expect(await store.listRepos("acme")).toEqual([
      expect.objectContaining({
        id: "repo-1",
        name: "demo",
        tags: { team: "platform" },
      }),
    ])

    expect(execute).toHaveBeenCalled()
    await store.close()
    expect(end).toHaveBeenCalled()
    vi.resetModules()
  })
})
