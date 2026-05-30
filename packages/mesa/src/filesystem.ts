import { promises as fs, readdirSync, type Dirent } from "node:fs"
import os from "node:os"
import path from "node:path"
import { Bash, type BufferEncoding, type CpOptions, type FileContent, type FsStat, type IFileSystem, type MkdirOptions, type RmOptions } from "just-bash"
import { InvalidApiUrlError, MissingApiKeyError, MesaApiError } from "./errors.js"
import type {
  BookmarkListArgs,
  BookmarkMoveArgs,
  BookmarkOps,
  ChangeInfo,
  ChangeListArgs,
  ChangeOps,
  ChangeResult,
  ChangeRevArgs,
  CreateChangeBody,
  GetChangeResponse,
  GetContentResponse,
  ListBookmarksResponse,
  ListChangesResponse,
  MesaBashOptions,
  MesaFileSystemConfig,
  Repo,
  Resolution,
} from "./types.js"
import { ROOT_CHANGE_ID } from "./types.js"
import { fromBase64, normalizeRepoPath, nowIso, sha256Hex, toBase64 } from "./utils.js"

type MesaLikeClient = {
  org: string
  getRepo(repo: string): Promise<Repo>
  listBookmarks(repo: string): Promise<ListBookmarksResponse>
  createBookmark(repo: string, name: string, changeId: string): Promise<void>
  moveBookmark(repo: string, name: string, changeId: string): Promise<void>
  listChanges(repo: string, bookmark?: string): Promise<ListChangesResponse>
  createChange(repo: string, body: CreateChangeBody): Promise<ChangeResult>
  getChange(repo: string, changeId: string): Promise<GetChangeResponse>
  patchChange(repo: string, changeId: string, body: { files?: CreateChangeBody["files"]; resolutions?: Resolution[] }): Promise<ChangeResult>
  getContent(repo: string, input: { change_id?: string; path?: string; depth?: number }): Promise<GetContentResponse>
}

type MountedRepoState = {
  repo: Repo
  bookmarkName: string | null
  mountedChangeId: string
  activeChangeId: string
}

type SnapshotEntry = {
  type: "file" | "symlink"
  mode: "100644" | "100755" | "120000"
  sha: string
  content: Uint8Array
}

type VirtualPathInfo = {
  normalized: string
  kind: "root" | "org" | "repo" | "other"
  orgName: string | null
  repoName: string | null
  repoPath: string
  legacyAlias: boolean
  localSegments: string[]
}

class HttpMesaClient implements MesaLikeClient {
  readonly org: string

  constructor(
    org: string,
    private readonly apiKey: string,
    private readonly baseUrl: string,
    private readonly fetchImpl: typeof globalThis.fetch = globalThis.fetch,
  ) {
    try {
      // eslint-disable-next-line no-new
      new URL(baseUrl)
    } catch {
      throw new InvalidApiUrlError(baseUrl)
    }

    this.org = org
  }

  private async request<T>(pathname: string, init?: RequestInit) {
    const response = await this.fetchImpl(new URL(pathname, this.baseUrl), {
      ...init,
      headers: {
        authorization: `Bearer ${this.apiKey}`,
        ...(init?.body ? { "content-type": "application/json" } : {}),
        ...(init?.headers ?? {}),
      },
    })

    if (!response.ok) {
      const payload = (await response.json().catch(() => ({ error: { code: "HTTP_ERROR", message: response.statusText } }))) as {
        error?: { code?: string; message?: string }
      }
      throw new MesaApiError(response.status, payload.error?.code ?? "HTTP_ERROR", payload.error?.message ?? response.statusText)
    }

    if (response.headers.get("content-type")?.includes("application/octet-stream")) {
      return new Uint8Array(await response.arrayBuffer()) as T
    }

    if (response.status === 204) {
      return undefined as T
    }

    return (await response.json()) as T
  }

  getRepo(repo: string) {
    return this.request<Repo>(`/${this.org}/${repo}`)
  }

  listBookmarks(repo: string) {
    return this.request<ListBookmarksResponse>(`/${this.org}/${repo}/bookmarks`)
  }

  async createBookmark(repo: string, name: string, changeId: string) {
    await this.request(`/${this.org}/${repo}/bookmarks`, {
      method: "POST",
      body: JSON.stringify({ name, change_id: changeId }),
    })
  }

  async moveBookmark(repo: string, name: string, changeId: string) {
    await this.request(`/${this.org}/${repo}/bookmarks/${encodeURIComponent(name)}`, {
      method: "PATCH",
      body: JSON.stringify({ change_id: changeId }),
    })
  }

  listChanges(repo: string, bookmark?: string) {
    const params = new URLSearchParams()
    if (bookmark) {
      params.set("bookmark", bookmark)
    }

    return this.request<ListChangesResponse>(`/${this.org}/${repo}/changes${params.size ? `?${params.toString()}` : ""}`)
  }

  createChange(repo: string, body: CreateChangeBody) {
    return this.request<ChangeResult>(`/${this.org}/${repo}/changes`, {
      method: "POST",
      body: JSON.stringify(body),
    })
  }

  getChange(repo: string, changeId: string) {
    return this.request<GetChangeResponse>(`/${this.org}/${repo}/changes/${changeId}`)
  }

  patchChange(repo: string, changeId: string, body: { files?: CreateChangeBody["files"]; resolutions?: Resolution[] }) {
    return this.request<ChangeResult>(`/${this.org}/${repo}/changes/${changeId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    })
  }

  getContent(repo: string, input: { change_id?: string; path?: string; depth?: number }) {
    const params = new URLSearchParams()
    if (input.change_id) {
      params.set("change_id", input.change_id)
    }
    if (input.path) {
      params.set("path", input.path)
    }
    if (input.depth !== undefined) {
      params.set("depth", String(input.depth))
    }

    return this.request<GetContentResponse>(`/${this.org}/${repo}/content${params.size ? `?${params.toString()}` : ""}`)
  }
}

const normalizeVirtualPath = (value: string) => {
  if (!value) {
    return "/"
  }

  const normalized = path.posix.resolve("/", value)
  return normalized
}

const toError = (code: string, message: string) => Object.assign(new Error(message), { code })

export class MesaFileSystem implements IFileSystem {
  private ready: Promise<void>
  private readonly client: MesaLikeClient
  private readonly states = new Map<string, MountedRepoState>()
  private readonly rootDir: string
  private readonly mode: "ro" | "rw"

  private constructor(
    client: MesaLikeClient,
    private readonly config: MesaFileSystemConfig,
  ) {
    this.client = client
    this.mode = config.mode ?? "rw"
    this.rootDir = path.join(os.tmpdir(), `mesa-fs-${Date.now()}-${Math.random().toString(16).slice(2)}`)
    this.ready = this.initialize()
  }

  static create(config: MesaFileSystemConfig) {
    const embeddedMesa = (config as MesaFileSystemConfig & { __embeddedClient?: MesaLikeClient }).__embeddedClient

    if (embeddedMesa) {
      return new MesaFileSystem(embeddedMesa, config)
    }

    if (!config.apiKey) {
      throw new MissingApiKeyError("MESA_API_KEY")
    }

    if (!config.apiBaseUrl) {
      throw new InvalidApiUrlError(String(config.apiBaseUrl))
    }

    return new MesaFileSystem(new HttpMesaClient(config.org, config.apiKey, config.apiBaseUrl), config)
  }

  private async initialize() {
    await fs.mkdir(this.rootDir, { recursive: true })
    await fs.mkdir(this.getOrgRoot(), { recursive: true })
    const repos = this.config.mountedRepos && this.config.mountedRepos !== "all"
      ? this.config.repos.filter((repo) => this.config.mountedRepos?.includes(repo.name))
      : this.config.repos

    for (const repoConfig of repos) {
      const repo = await this.client.getRepo(repoConfig.name)
      let bookmarkName: string | null = null
      let changeId = repoConfig.changeId ?? ROOT_CHANGE_ID

      if (repoConfig.bookmark || !repoConfig.changeId) {
        bookmarkName = repoConfig.bookmark ?? repo.default_bookmark
        const bookmarks = await this.client.listBookmarks(repo.name)
        const match = bookmarks.bookmarks.find((bookmark) => bookmark.name === bookmarkName)
        if (!match) {
          throw new MesaApiError(404, "NOT_FOUND", `Bookmark ${bookmarkName} was not found in repository ${repo.name}.`)
        }
        changeId = match.change_id
      }

      this.states.set(repo.name, {
        repo,
        bookmarkName,
        mountedChangeId: changeId,
        activeChangeId: changeId,
      })

      await this.materializeRepo(repo.name)
    }
  }

  private async ensureReady() {
    await this.ready
  }

  private getOrgRoot() {
    return path.join(this.rootDir, this.client.org)
  }

  private getRepoRoot(repoName: string) {
    return path.join(this.getOrgRoot(), repoName)
  }

  private async materializeRepo(repoName: string) {
    const state = this.getState(repoName)
    const targetRoot = this.getRepoRoot(repoName)
    await fs.rm(targetRoot, { recursive: true, force: true })
    await fs.mkdir(targetRoot, { recursive: true })

    const snapshot = await this.readSnapshot(repoName, state.activeChangeId)
    const dirs = new Set<string>()

    for (const repoPath of Object.keys(snapshot).sort()) {
      let current = normalizeRepoPath(repoPath)
      while (current) {
        current = path.posix.dirname(current)
        if (current && current !== ".") {
          dirs.add(current)
        } else {
          current = ""
        }
      }
    }

    for (const directory of Array.from(dirs).sort()) {
      await fs.mkdir(path.join(targetRoot, directory), { recursive: true })
    }

    for (const [repoPath, entry] of Object.entries(snapshot)) {
      const localPath = path.join(targetRoot, repoPath)
      await fs.mkdir(path.dirname(localPath), { recursive: true })
      if (entry.type === "symlink") {
        await fs.symlink(Buffer.from(entry.content).toString("utf8"), localPath)
      } else {
        await fs.writeFile(localPath, entry.content)
        if (entry.mode === "100755") {
          await fs.chmod(localPath, 0o755)
        }
      }
    }
  }

  private async readSnapshot(repoName: string, changeId: string): Promise<Record<string, SnapshotEntry>> {
    const entries: Record<string, SnapshotEntry> = {}
    const traverse = async (repoPath = ""): Promise<void> => {
      const content = await this.client.getContent(repoName, {
        change_id: changeId,
        path: repoPath || undefined,
        depth: 1,
      })

      if (content.type === "dir") {
        for (const entry of content.entries) {
          if (entry.type === "dir") {
            await traverse(entry.path)
            continue
          }

          const next = await this.client.getContent(repoName, {
            change_id: changeId,
            path: entry.path,
          })

          if (next.type === "dir") {
            continue
          }

          entries[entry.path] = {
            type: next.type,
            mode: next.mode,
            sha: next.sha,
            content: fromBase64(next.content),
          }
        }
        return
      }

      entries[content.path] = {
        type: content.type,
        mode: content.mode,
        sha: content.sha,
        content: fromBase64(content.content),
      }
    }

    if (changeId === ROOT_CHANGE_ID) {
      return entries
    }

    await traverse("")
    return entries
  }

  private getState(repoName: string) {
    const state = this.states.get(repoName)
    if (!state) {
      throw toError("ENOENT", `Repository ${repoName} is not mounted.`)
    }
    return state
  }

  private splitVirtualPath(input: string): VirtualPathInfo {
    const normalized = normalizeVirtualPath(input)
    if (normalized === "/") {
      return {
        normalized,
        kind: "root",
        orgName: null,
        repoName: null,
        repoPath: "",
        legacyAlias: false,
        localSegments: [],
      }
    }

    const segments = normalized.split("/").filter(Boolean)
    const [first, ...rest] = segments

    if (first === this.client.org) {
      if (rest.length === 0) {
        return {
          normalized,
          kind: "org",
          orgName: first,
          repoName: null,
          repoPath: "",
          legacyAlias: false,
          localSegments: segments,
        }
      }

      const [repoName, ...repoRest] = rest
      return {
        normalized,
        kind: "repo",
        orgName: first,
        repoName,
        repoPath: normalizeRepoPath(repoRest.join("/")),
        legacyAlias: false,
        localSegments: segments,
      }
    }

    if (this.states.has(first)) {
      return {
        normalized,
        kind: "repo",
        orgName: this.client.org,
        repoName: first,
        repoPath: normalizeRepoPath(rest.join("/")),
        legacyAlias: true,
        localSegments: segments,
      }
    }

    return {
      normalized,
      kind: "other",
      orgName: null,
      repoName: null,
      repoPath: "",
      legacyAlias: false,
      localSegments: segments,
    }
  }

  private toLocalPath(input: string) {
    const info = this.splitVirtualPath(input)
    if (info.kind === "root") {
      return this.rootDir
    }

    if (info.kind === "repo" && info.repoName && info.orgName) {
      return path.join(this.rootDir, info.orgName, info.repoName, info.repoPath)
    }

    return path.join(this.rootDir, ...info.localSegments)
  }

  private toVirtualPath(localPath: string) {
    const relative = path.relative(this.rootDir, localPath).replace(/\\/g, "/")
    return relative ? `/${relative}` : "/"
  }

  private async ensureWritable(repoName: string) {
    if (this.mode === "ro") {
      throw toError("EROFS", "Mesa filesystem is mounted read-only.")
    }

    const state = this.getState(repoName)
    if (state.bookmarkName && state.activeChangeId === state.mountedChangeId) {
      const next = await this.client.createChange(repoName, {
        base_change_id: state.mountedChangeId,
        message: `Filesystem session for ${repoName}`,
        author: { name: "Mesa FS", email: "fs@mesa.local", date: nowIso() },
        committer: { name: "Mesa FS", email: "fs@mesa.local", date: nowIso() },
      })
      state.activeChangeId = next.changeOid
    }
  }

  private async syncRepo(repoName: string) {
    const state = this.getState(repoName)
    const remote = await this.readSnapshot(repoName, state.activeChangeId)
    const local = await this.readLocalSnapshot(repoName)
    const paths = new Set([...Object.keys(remote), ...Object.keys(local)])
    const operations: CreateChangeBody["files"] = []

    for (const repoPath of paths) {
      const before = remote[repoPath]
      const after = local[repoPath]

      if (!before && after) {
        operations.push(this.snapshotEntryToOp(repoPath, after))
        continue
      }

      if (before && !after) {
        operations.push({ path: repoPath, action: "delete" })
        continue
      }

      if (!before || !after) {
        continue
      }

      const same = before.mode === after.mode && before.sha === after.sha && before.type === after.type
      if (!same) {
        operations.push(this.snapshotEntryToOp(repoPath, after))
      }
    }

    if (operations.length === 0) {
      return
    }

    await this.client.patchChange(repoName, state.activeChangeId, { files: operations })
  }

  private snapshotEntryToOp(repoPath: string, entry: SnapshotEntry) {
    return {
      path: repoPath,
      content: toBase64(entry.content),
      encoding: "base64" as const,
      mode: entry.mode,
    }
  }

  private async readLocalSnapshot(repoName: string): Promise<Record<string, SnapshotEntry>> {
    const root = this.getRepoRoot(repoName)
    const entries: Record<string, SnapshotEntry> = {}

    const walk = async (directory: string) => {
      const listing = await fs.readdir(directory, { withFileTypes: true })
      for (const entry of listing) {
        const localPath = path.join(directory, entry.name)
        const relative = normalizeRepoPath(path.relative(root, localPath).replace(/\\/g, "/"))

        if (entry.isDirectory()) {
          await walk(localPath)
          continue
        }

        if (entry.isSymbolicLink()) {
          const target = await fs.readlink(localPath)
          const bytes = Buffer.from(target, "utf8")
          entries[relative] = {
            type: "symlink",
            mode: "120000",
            sha: sha256Hex(bytes),
            content: bytes,
          }
          continue
        }

        const bytes = await fs.readFile(localPath)
        const stat = await fs.stat(localPath)
        entries[relative] = {
          type: "file",
          mode: stat.mode & 0o111 ? "100755" : "100644",
          sha: sha256Hex(bytes),
          content: bytes,
        }
      }
    }

    try {
      await walk(root)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error
      }
    }

    return entries
  }

  private async syncImpactedRepos(paths: string[]) {
    const repos = new Set(
      paths
        .map((value) => this.splitVirtualPath(value).repoName)
        .filter((value): value is string => Boolean(value)),
    )
    for (const repo of repos) {
      await this.ensureWritable(repo)
      await this.syncRepo(repo)
    }
  }

  async readFile(filePath: string, options?: { encoding?: BufferEncoding | null } | BufferEncoding): Promise<string> {
    await this.ensureReady()
    const encoding = (typeof options === "string" ? options : options?.encoding) ?? "utf8"
    const buffer = await fs.readFile(this.toLocalPath(filePath))
    return Buffer.from(buffer).toString((encoding === "binary" ? "latin1" : encoding) as BufferEncoding)
  }

  async readFileBuffer(filePath: string): Promise<Uint8Array> {
    await this.ensureReady()
    const buffer = await fs.readFile(this.toLocalPath(filePath))
    return new Uint8Array(buffer)
  }

  async writeFile(filePath: string, content: FileContent, options?: { encoding?: BufferEncoding } | BufferEncoding) {
    await this.ensureReady()
    const info = this.splitVirtualPath(filePath)
    if (info.kind !== "repo" || !info.repoName) {
      if (info.kind === "root" || info.kind === "org") {
        throw toError("EISDIR", "Cannot write to the mount root.")
      }

      throw toError("ENOENT", `Path ${info.normalized} was not found.`)
    }

    await this.ensureWritable(info.repoName)
    const localPath = this.toLocalPath(filePath)
    await fs.mkdir(path.dirname(localPath), { recursive: true })
    await fs.writeFile(localPath, content, typeof options === "string" ? { encoding: options } : options)
    await this.syncRepo(info.repoName)
  }

  async appendFile(filePath: string, content: FileContent, options?: { encoding?: BufferEncoding } | BufferEncoding) {
    await this.ensureReady()
    const info = this.splitVirtualPath(filePath)
    if (info.kind !== "repo" || !info.repoName) {
      if (info.kind === "root" || info.kind === "org") {
        throw toError("EISDIR", "Cannot append to the mount root.")
      }

      throw toError("ENOENT", `Path ${info.normalized} was not found.`)
    }

    await this.ensureWritable(info.repoName)
    const localPath = this.toLocalPath(filePath)
    await fs.mkdir(path.dirname(localPath), { recursive: true })
    await fs.appendFile(localPath, content, typeof options === "string" ? { encoding: options } : options)
    await this.syncRepo(info.repoName)
  }

  async exists(filePath: string) {
    await this.ensureReady()
    const info = this.splitVirtualPath(filePath)
    if (info.kind === "root") {
      return true
    }

    if (info.kind === "org" && info.orgName === this.client.org) {
      return true
    }

    try {
      await fs.lstat(this.toLocalPath(filePath))
      return true
    } catch {
      return false
    }
  }

  private createDirectoryStat(): FsStat {
    return {
      isFile: false,
      isDirectory: true,
      isSymbolicLink: false,
      mode: 0o755,
      size: 0,
      mtime: new Date(),
    }
  }

  async stat(filePath: string): Promise<FsStat> {
    await this.ensureReady()
    const info = this.splitVirtualPath(filePath)
    if (info.kind === "root" || (info.kind === "org" && info.orgName === this.client.org)) {
      return this.createDirectoryStat()
    }

    const stat = await fs.stat(this.toLocalPath(filePath))
    return {
      isFile: stat.isFile(),
      isDirectory: stat.isDirectory(),
      isSymbolicLink: stat.isSymbolicLink(),
      mode: stat.mode,
      size: stat.size,
      mtime: stat.mtime,
    }
  }

  async lstat(filePath: string): Promise<FsStat> {
    await this.ensureReady()
    const info = this.splitVirtualPath(filePath)
    if (info.kind === "root" || (info.kind === "org" && info.orgName === this.client.org)) {
      return this.createDirectoryStat()
    }

    const stat = await fs.lstat(this.toLocalPath(filePath))
    return {
      isFile: stat.isFile(),
      isDirectory: stat.isDirectory(),
      isSymbolicLink: stat.isSymbolicLink(),
      mode: stat.mode,
      size: stat.size,
      mtime: stat.mtime,
    }
  }

  async mkdir(dirPath: string, options?: MkdirOptions) {
    await this.ensureReady()
    const info = this.splitVirtualPath(dirPath)
    if (info.kind === "root" || info.kind === "org") {
      return
    }

    if (info.kind !== "repo" || !info.repoName) {
      throw toError("ENOENT", `Path ${info.normalized} was not found.`)
    }

    await this.ensureWritable(info.repoName)
    await fs.mkdir(this.toLocalPath(dirPath), { recursive: options?.recursive })
    await this.syncRepo(info.repoName)
  }

  async readdir(dirPath: string) {
    await this.ensureReady()
    const info = this.splitVirtualPath(dirPath)
    if (info.kind === "root") {
      return [this.client.org]
    }

    if (info.kind === "org" && info.orgName === this.client.org) {
      return Array.from(this.states.keys()).sort()
    }

    return fs.readdir(this.toLocalPath(dirPath))
  }

  async readdirWithFileTypes(dirPath: string) {
    await this.ensureReady()
    const info = this.splitVirtualPath(dirPath)
    if (info.kind === "root") {
      return [{
        name: this.client.org,
        isFile: false,
        isDirectory: true,
        isSymbolicLink: false,
      }]
    }

    if (info.kind === "org" && info.orgName === this.client.org) {
      return Array.from(this.states.keys()).sort().map((name) => ({
        name,
        isFile: false,
        isDirectory: true,
        isSymbolicLink: false,
      }))
    }

    const listing = await fs.readdir(this.toLocalPath(dirPath), { withFileTypes: true })
    return listing.map((entry) => ({
      name: entry.name,
      isFile: entry.isFile(),
      isDirectory: entry.isDirectory(),
      isSymbolicLink: entry.isSymbolicLink(),
    }))
  }

  async rm(targetPath: string, options?: RmOptions) {
    await this.ensureReady()
    const info = this.splitVirtualPath(targetPath)
    if (info.kind === "root" || info.kind === "org") {
      throw toError("EPERM", "Cannot remove the mount root.")
    }

    if (info.kind !== "repo" || !info.repoName) {
      throw toError("ENOENT", `Path ${info.normalized} was not found.`)
    }

    await this.ensureWritable(info.repoName)
    await fs.rm(this.toLocalPath(targetPath), {
      recursive: options?.recursive ?? false,
      force: options?.force ?? false,
    })
    await this.syncRepo(info.repoName)
  }

  async cp(src: string, dest: string, options?: CpOptions) {
    await this.ensureReady()
    await fs.cp(this.toLocalPath(src), this.toLocalPath(dest), { recursive: options?.recursive })
    await this.syncImpactedRepos([src, dest])
  }

  async mv(src: string, dest: string) {
    await this.ensureReady()
    await fs.rename(this.toLocalPath(src), this.toLocalPath(dest))
    await this.syncImpactedRepos([src, dest])
  }

  resolvePath(base: string, target: string) {
    return normalizeVirtualPath(path.posix.resolve(base, target))
  }

  getAllPaths() {
    const all: string[] = ["/"]
    const walk = (directory: string) => {
      const entries = readdirSync(directory, { withFileTypes: true }) as Dirent[]
      for (const entry of entries) {
        const fullPath = path.join(directory, entry.name)
        all.push(this.toVirtualPath(fullPath))
        if (entry.isDirectory()) {
          walk(fullPath)
        }
      }
    }

    try {
      walk(this.rootDir)
    } catch {
      return all
    }

    return all.sort()
  }

  async chmod(targetPath: string, mode: number) {
    await this.ensureReady()
    const info = this.splitVirtualPath(targetPath)
    if (info.kind === "root" || info.kind === "org") {
      throw toError("EPERM", "Cannot chmod the mount root.")
    }

    if (info.kind !== "repo" || !info.repoName) {
      throw toError("ENOENT", `Path ${info.normalized} was not found.`)
    }

    await this.ensureWritable(info.repoName)
    await fs.chmod(this.toLocalPath(targetPath), mode)
    await this.syncRepo(info.repoName)
  }

  async symlink(target: string, linkPath: string) {
    await this.ensureReady()
    const info = this.splitVirtualPath(linkPath)
    if (info.kind === "root" || info.kind === "org") {
      throw toError("EPERM", "Cannot create a symlink in the mount root.")
    }

    if (info.kind !== "repo" || !info.repoName) {
      throw toError("ENOENT", `Path ${info.normalized} was not found.`)
    }

    await this.ensureWritable(info.repoName)
    const localPath = this.toLocalPath(linkPath)
    await fs.mkdir(path.dirname(localPath), { recursive: true })
    await fs.symlink(target, localPath)
    await this.syncRepo(info.repoName)
  }

  async link(existingPath: string, newPath: string) {
    await this.ensureReady()
    await fs.link(this.toLocalPath(existingPath), this.toLocalPath(newPath))
    await this.syncImpactedRepos([existingPath, newPath])
  }

  async readlink(targetPath: string) {
    await this.ensureReady()
    return fs.readlink(this.toLocalPath(targetPath))
  }

  async realpath(targetPath: string) {
    await this.ensureReady()
    const [resolvedRoot, resolvedTarget] = await Promise.all([
      fs.realpath(this.rootDir),
      fs.realpath(this.toLocalPath(targetPath)),
    ])
    const relative = path.relative(resolvedRoot, resolvedTarget).replace(/\\/g, "/")
    return relative ? `/${relative}` : "/"
  }

  async utimes(targetPath: string, atime: Date, mtime: Date) {
    await this.ensureReady()
    const info = this.splitVirtualPath(targetPath)
    if (info.kind === "root" || info.kind === "org") {
      throw toError("EPERM", "Cannot update timestamps on the mount root.")
    }

    if (info.kind !== "repo" || !info.repoName) {
      throw toError("ENOENT", `Path ${info.normalized} was not found.`)
    }

    await this.ensureWritable(info.repoName)
    await fs.utimes(this.toLocalPath(targetPath), atime, mtime)
    await this.syncRepo(info.repoName)
  }

  readonly change: ChangeOps = {
    new: async (args: ChangeRevArgs) => {
      await this.ensureReady()
      const state = this.getState(args.repo)
      const bookmarkArg = (args as { bookmark?: string }).bookmark
      const changeArg = (args as { changeId?: string }).changeId
      const base_change_id = bookmarkArg
        ? ((await this.client.listBookmarks(args.repo)).bookmarks.find((bookmark) => bookmark.name === bookmarkArg)?.change_id ?? ROOT_CHANGE_ID)
        : (changeArg ?? ROOT_CHANGE_ID)

      const change = await this.client.createChange(args.repo, {
        base_change_id,
        message: `Fork from ${base_change_id}`,
        author: { name: "Mesa FS", email: "fs@mesa.local", date: nowIso() },
        committer: { name: "Mesa FS", email: "fs@mesa.local", date: nowIso() },
      })

      state.activeChangeId = change.changeOid
      state.bookmarkName = bookmarkArg ?? null
      await this.materializeRepo(args.repo)
      return {
        changeOid: change.changeOid,
      }
    },
    edit: async (args: ChangeRevArgs) => {
      await this.ensureReady()
      const state = this.getState(args.repo)
      const bookmarkArg = (args as { bookmark?: string }).bookmark
      const changeArg = (args as { changeId?: string }).changeId
      let changeId: string = ROOT_CHANGE_ID
      if (bookmarkArg) {
        const bookmark = (await this.client.listBookmarks(args.repo)).bookmarks.find((entry) => entry.name === bookmarkArg)
        if (!bookmark) {
          throw new MesaApiError(404, "NOT_FOUND", `Bookmark ${bookmarkArg} was not found.`)
        }

        changeId = bookmark.change_id
        state.bookmarkName = bookmarkArg
      } else {
        changeId = changeArg ?? ROOT_CHANGE_ID
        state.bookmarkName = null
      }

      state.activeChangeId = changeId
      state.mountedChangeId = changeId
      await this.materializeRepo(args.repo)
      return {
        changeOid: changeId,
      }
    },
    list: async (args: ChangeListArgs) => {
      await this.ensureReady()
      const state = this.getState(args.repo)
      const result = await this.client.listChanges(args.repo, state.bookmarkName ?? undefined)
      return (args.limit && args.limit > 0 ? result.changes.slice(0, args.limit) : result.changes).map((change) => ({
        changeId: change.id,
        commitOid: change.current_commit_oid,
      })) satisfies ChangeInfo[]
    },
  }

  readonly bookmark: BookmarkOps = {
    create: async (args) => {
      await this.ensureReady()
      const state = this.getState(args.repo)
      await this.client.createBookmark(args.repo, args.name, state.activeChangeId)
    },
    move: async (args: BookmarkMoveArgs) => {
      await this.ensureReady()
      await this.client.moveBookmark(args.repo, args.name, args.changeId)
    },
    list: async (args: BookmarkListArgs) => {
      await this.ensureReady()
      const bookmarks = await this.client.listBookmarks(args.repo)
      return bookmarks.bookmarks.map((bookmark) => bookmark.name)
    },
  }

  bash(options?: MesaBashOptions) {
    return new Bash({
      fs: this,
      cwd: options?.cwd ?? "/",
      ...options,
    })
  }
}
