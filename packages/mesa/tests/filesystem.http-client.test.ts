import { MesaFileSystem } from "../src/filesystem.js"
import { MesaApiError } from "../src/errors.js"
import { ROOT_CHANGE_ID } from "../src/types.js"

const repo = {
  id: "repo-1",
  org: "acme",
  name: "remote",
  default_bookmark: "main",
  head_change_id: "c1",
  created_at: "2026-05-01T00:00:00.000Z",
  tags: {},
}

const base64 = (value: string) => Buffer.from(value).toString("base64")

const makeRemoteFetch = () => {
  const bookmarks = [
    { name: "feature", change_id: "c2", is_default: false },
    { name: "main", change_id: "c1", is_default: true },
  ]
  const changes = [
    {
      id: "c2",
      current_commit_oid: "oid-2",
      is_conflicted: false,
      message: "Feature",
      author: { name: "Mesa", email: "mesa@example.com" },
      committer: { name: "Mesa", email: "mesa@example.com" },
      parents: ["c1"],
      created_at: "2026-05-01T00:00:00.000Z",
      updated_at: "2026-05-01T00:00:00.000Z",
    },
    {
      id: "c1",
      current_commit_oid: "oid-1",
      is_conflicted: false,
      message: "Main",
      author: { name: "Mesa", email: "mesa@example.com" },
      committer: { name: "Mesa", email: "mesa@example.com" },
      parents: [ROOT_CHANGE_ID],
      created_at: "2026-05-01T00:00:00.000Z",
      updated_at: "2026-05-01T00:00:00.000Z",
    },
  ]

  const fetchMock = vi.fn(async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input))
    const pathname = url.pathname
    const query = url.searchParams

    if (init?.headers && "authorization" in init.headers) {
      expect(String((init.headers as Record<string, string>).authorization)).toBe("Bearer token")
    }

    if (pathname === "/acme/remote") {
      return Response.json(repo)
    }

    if (pathname === "/acme/remote/bookmarks" && (!init?.method || init.method === "GET")) {
      return Response.json({
        bookmarks,
        next_cursor: null,
        has_more: false,
      })
    }

    if (pathname === "/acme/remote/bookmarks" && init?.method === "POST") {
      const body = JSON.parse(String(init.body))
      bookmarks.push({ name: body.name, change_id: body.change_id, is_default: false })
      return new Response(null, { status: 204 })
    }

    if (pathname.startsWith("/acme/remote/bookmarks/") && init?.method === "PATCH") {
      const bookmarkName = decodeURIComponent(pathname.split("/").at(-1) ?? "")
      const body = JSON.parse(String(init.body))
      const bookmark = bookmarks.find((entry) => entry.name === bookmarkName)
      if (bookmark) {
        bookmark.change_id = body.change_id
      }
      return new Response(null, { status: 204 })
    }

    if (pathname === "/acme/remote/changes" && (!init?.method || init.method === "GET")) {
      const bookmarkName = query.get("bookmark")
      return Response.json({
        changes: bookmarkName ? changes.filter((change) => change.id === (bookmarks.find((entry) => entry.name === bookmarkName)?.change_id ?? "")) : changes,
        next_cursor: null,
        has_more: false,
      })
    }

    if (pathname === "/acme/remote/changes" && init?.method === "POST") {
      return Response.json({ changeOid: "c3" })
    }

    if (pathname === "/acme/remote/changes/c3" && init?.method === "PATCH") {
      return Response.json({ changeOid: "c3" })
    }

    if (pathname === "/acme/remote/changes/c3" && (!init?.method || init.method === "GET")) {
      return Response.json({
        ...changes[0],
        id: "c3",
        files: ["README.md", "docs/note.txt", "link.txt"],
        conflicts: [],
      })
    }

    if (pathname === "/acme/remote/content") {
      const changeId = query.get("change_id") ?? "c1"
      const repoPath = query.get("path")

      if (changeId === ROOT_CHANGE_ID) {
        return Response.json({
          type: "dir",
          name: "",
          path: "",
          sha: "root",
          child_count: 0,
          entries: [],
        })
      }

      if (!repoPath) {
        return Response.json({
          type: "dir",
          name: "",
          path: "",
          sha: "root",
          child_count: 3,
          entries: [
            { type: "file", name: "README.md", path: "README.md", sha: "sha-readme", size: 12, mode: "100644" },
            { type: "dir", name: "docs", path: "docs", sha: "sha-docs" },
            { type: "symlink", name: "link.txt", path: "link.txt", sha: "sha-link", size: 8, mode: "120000" },
          ],
        })
      }

      if (repoPath === "README.md") {
        return Response.json({
          type: "file",
          name: "README.md",
          path: "README.md",
          sha: "sha-readme",
          size: 12,
          encoding: "base64",
          content: base64("remote readme"),
          mode: "100644",
        })
      }

      if (repoPath === "docs") {
        return Response.json({
          type: "dir",
          name: "docs",
          path: "docs",
          sha: "sha-docs",
          child_count: 1,
          entries: [{ type: "file", name: "note.txt", path: "docs/note.txt", sha: "sha-note", size: 9, mode: "100644" }],
        })
      }

      if (repoPath === "docs/note.txt") {
        return Response.json({
          type: "file",
          name: "note.txt",
          path: "docs/note.txt",
          sha: "sha-note",
          size: 9,
          encoding: "base64",
          content: base64("remote note"),
          mode: "100644",
        })
      }

      if (repoPath === "link.txt") {
        return Response.json({
          type: "symlink",
          name: "link.txt",
          path: "link.txt",
          sha: "sha-link",
          size: 8,
          encoding: "base64",
          content: base64("README.md"),
          mode: "120000",
        })
      }
    }

    return new Response(JSON.stringify({ error: { code: "NOT_FOUND", message: `${pathname} not found` } }), {
      status: 404,
      headers: { "content-type": "application/json" },
    })
  })

  return fetchMock
}

describe("MesaFileSystem over HTTP", () => {
  it("mounts remote repositories through the HTTP client", async () => {
    const fetchMock = makeRemoteFetch()
    vi.stubGlobal("fetch", fetchMock)

    const fs = MesaFileSystem.create({
      org: "acme",
      apiKey: "token",
      apiBaseUrl: "https://mesa.test",
      repos: [{ name: "remote", bookmark: "main" }, { name: "ignored", changeId: ROOT_CHANGE_ID }],
      mountedRepos: ["remote"],
      mode: "rw",
    })

    expect(await fs.readFile("/acme/remote/README.md")).toBe("remote readme")
    expect(await fs.readFile("/remote/README.md")).toBe("remote readme")
    expect(await fs.readFile("/acme/remote/docs/note.txt")).toBe("remote note")
    expect(await fs.readlink("/acme/remote/link.txt")).toBe("README.md")
    expect(await fs.readdir("/")).toEqual(["acme"])
    expect(await fs.readdir("/acme")).toEqual(["remote"])

    await fs.bookmark.create({ repo: "remote", name: "release" })
    await fs.bookmark.move({ repo: "remote", name: "release", changeId: "c2" })
    expect(await fs.bookmark.list({ repo: "remote" })).toContain("release")

    expect(await fs.change.list({ repo: "remote", limit: 1 })).toEqual([{ changeId: "c1", commitOid: "oid-1" }])
    expect(await fs.change.new({ repo: "remote", bookmark: "main" })).toEqual({ changeOid: "c3" })
    expect(await fs.change.new({ repo: "remote", changeId: "c1" })).toEqual({ changeOid: "c3" })
    expect(await fs.change.edit({ repo: "remote", bookmark: "main" })).toEqual({ changeOid: "c1" })
    expect(await fs.change.edit({ repo: "remote", changeId: "c3" })).toEqual({ changeOid: "c3" })

    await expect(fs.change.edit({ repo: "remote", bookmark: "missing" })).rejects.toMatchObject({
      status: 404,
      code: "NOT_FOUND",
    })
  })

  it("surfaces JSON and fallback HTTP errors from the remote client", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL | string) => {
        const pathname = new URL(String(input)).pathname
        if (pathname === "/acme/error-json") {
          return new Response(JSON.stringify({ error: { code: "BROKEN", message: "bad request" } }), {
            status: 400,
            headers: { "content-type": "application/json" },
          })
        }

        return new Response("gateway blew up", { status: 502, statusText: "Bad Gateway" })
      }),
    )

    const jsonFailure = MesaFileSystem.create({
      org: "acme",
      apiKey: "token",
      apiBaseUrl: "https://mesa.test",
      repos: [{ name: "error-json", changeId: ROOT_CHANGE_ID }],
      mode: "ro",
    })
    await expect(jsonFailure.readdir("/")).rejects.toMatchObject({
      status: 400,
      code: "BROKEN",
    })

    const textFailure = MesaFileSystem.create({
      org: "acme",
      apiKey: "token",
      apiBaseUrl: "https://mesa.test",
      repos: [{ name: "error-text", changeId: ROOT_CHANGE_ID }],
      mode: "ro",
    })
    await expect(textFailure.readdir("/")).rejects.toMatchObject({
      status: 502,
      code: "HTTP_ERROR",
    })
  })

  it("fails initialization when the requested bookmark does not exist", async () => {
    vi.stubGlobal("fetch", makeRemoteFetch())

    const fs = MesaFileSystem.create({
      org: "acme",
      apiKey: "token",
      apiBaseUrl: "https://mesa.test",
      repos: [{ name: "remote", bookmark: "unknown-bookmark" }],
      mode: "ro",
    })

    await expect(fs.readdir("/")).rejects.toMatchObject({
      status: 404,
      code: "NOT_FOUND",
    })
  })

  it("preserves MesaApiError instances during transport", async () => {
    const error = new MesaApiError(409, "CONFLICT", "already exists")
    expect(error.code).toBe("CONFLICT")
  })
})
