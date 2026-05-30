import { createHmac } from "node:crypto"
import { createTwoFilesPatch, diffLines } from "diff"
import { MesaApiError, MissingWebhookSecretError, MesaWebhookVerificationError } from "./errors.js"
import { type ChangeRecord, type ConflictRecord, MetadataStore } from "./database.js"
import { type ManifestEntry, type SnapshotManifest, S3Storage } from "./storage.js"
import { ROOT_CHANGE_ID, ROOT_COMMIT_OID } from "./types.js"
import type {
  Bookmark,
  BookmarkCreatedPayload,
  BookmarkDeletedPayload,
  BookmarkMergedPayload,
  BookmarkMovedPayload,
  ChangeCreatedPayload,
  ChangeEvolvedPayload,
  ChangeSummary,
  ConflictedDiffEntry,
  CreateApiKeyBody,
  CreateApiKeyResponse,
  CreateChangeBody,
  CreateWebhookTargetBody,
  CreateWebhookTargetResponse,
  DiffEntry,
  DiffHunk,
  DirectoryEntry,
  GetChangeResponse,
  GetContentResponse,
  GetDiffQuery,
  GetDiffResponse,
  GetOrgResponse,
  ListApiKeysQuery,
  ListApiKeysResponse,
  ListBookmarksResponse,
  ListChangesQuery,
  ListChangesResponse,
  ListReposQuery,
  ListReposResponse,
  ListWebhookTargetsResponse,
  MergeBookmarkBody,
  MergeBookmarkResponse,
  Organization,
  Person,
  Repo,
  RepoCreatedPayload,
  RepoDeletedPayload,
  RepoUpdatedPayload,
  Resolution,
  Scope,
  UpdateApiKeyBody,
  UpdateApiKeyResponse,
  UpdateChangeBody,
  UpdateRepoBody,
  UpdateWebhookTargetBody,
  WebhookEvent,
  WebhookEventName,
  WebhookHandler,
  WebhookTarget,
} from "./types.js"
import {
  applyTagPatch,
  basename,
  ensurePerson,
  fromBase64,
  isTextLike,
  joinRepoPath,
  matchesTagFilter,
  normalizeRepoPath,
  normalizeTags,
  nowIso,
  paginate,
  parseTagFilter,
  randomHex,
  sha256Hex,
  stableStringify,
  toBase64,
} from "./utils.js"

type AuthContext = {
  org: string
  keyId: string | null
  keyName: string | null
  scopes: string[]
  repoIds: string[] | null
  embedded: boolean
}

type ChangeMaterialization = {
  manifest: SnapshotManifest
  conflicts: ConflictRecord[]
}

type WebhookTargetInternal = WebhookTarget & {
  org_slug: string
  secret: string
}

type CreateRepoInput = {
  org: string
  body: {
    name?: string
    default_bookmark?: string
    tags?: Record<string, string>
  }
}

type CreateChangeInput = {
  org: string
  repo: string
  body: CreateChangeBody
}

type UpdateChangeInput = {
  org: string
  repo: string
  change_id: string
  body: UpdateChangeBody
}

type CreateBookmarkInput = {
  org: string
  repo: string
  body: {
    name: string
    change_id: string
  }
}

type MoveBookmarkInput = {
  org: string
  repo: string
  bookmark: string
  body: {
    change_id: string
  }
}

type ContentQuery = {
  org: string
  repo: string
  change_id?: string
  path?: string
  depth?: number
}

const SIGNATURE_HEADER = "x-depot-signature"
const DEFAULT_EVENTS: WebhookEventName[] = [
  "repo.created",
  "repo.updated",
  "repo.deleted",
  "bookmark.created",
  "bookmark.deleted",
  "bookmark.moved",
  "bookmark.merged",
  "change.created",
  "change.evolved",
  "push",
]

const ROOT_PERSON: Person = {
  name: "Mesa Root",
  email: "root@mesa.local",
}

const serializeEntry = (entry: ManifestEntry | undefined) =>
  entry
    ? {
        type: entry.type,
        sha: entry.sha,
        size: entry.size,
        mode: entry.mode,
      }
    : null

const entryEquals = (left: ManifestEntry | undefined, right: ManifestEntry | undefined) =>
  stableStringify(serializeEntry(left)) === stableStringify(serializeEntry(right))

const getDirectorySha = (entries: DirectoryMap["entries"]) =>
  sha256Hex(stableStringify(entries))

type DirectoryMap = {
  entries: Record<string, { kind: "dir" } | { kind: "file"; entry: ManifestEntry }>
}

export const sign = (secret: string, timestamp: number, rawBody: string) =>
  `t=${timestamp},sha256=${createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex")}`

export class MesaEngine {
  private readonly webhookHandlers = new Map<WebhookEventName, Set<WebhookHandler>>()

  constructor(
    private readonly store: MetadataStore,
    private readonly storage: S3Storage,
    private readonly options: {
      fetch: typeof globalThis.fetch
      publicBaseUrl?: string
      webhookSecret?: string
      defaultOrg: string
      userAgent?: string
    },
  ) {}

  static async create(options: {
    defaultOrg: string
    storage: ConstructorParameters<typeof S3Storage>[0]
    database: Parameters<typeof MetadataStore.create>[0]
    fetch: typeof globalThis.fetch
    publicBaseUrl?: string
    webhookSecret?: string
    userAgent?: string
  }) {
    const store = await MetadataStore.create(options.database)
    const storage = new S3Storage(options.storage)
    const engine = new MesaEngine(store, storage, {
      fetch: options.fetch,
      publicBaseUrl: options.publicBaseUrl,
      webhookSecret: options.webhookSecret,
      defaultOrg: options.defaultOrg,
      userAgent: options.userAgent,
    })

    await store.ensureOrg(options.defaultOrg)
    return engine
  }

  get publicBaseUrl(): string | undefined {
    return this.options.publicBaseUrl
  }

  async close() {
    await this.store.close()
  }

  adminContext(org = this.options.defaultOrg): AuthContext {
    return {
      org,
      keyId: null,
      keyName: null,
      scopes: ["admin"],
      repoIds: null,
      embedded: true,
    }
  }

  async bootstrapApiKey(org: string, value: string) {
    const existing = await this.store.listApiKeys(org)
    const hasActiveAdmin = existing.some((key) => key.revoked_at === null && key.scopes.includes("admin"))

    if (hasActiveAdmin) {
      return null
    }

    return this.createApiKey(this.adminContext(org), org, {
      scopes: ["admin"],
      name: "bootstrap",
    }, value)
  }

  async authenticate(org: string, token: string): Promise<AuthContext> {
    const keyHash = sha256Hex(token)
    const record = await this.store.getApiKeyByHash(org, keyHash)

    if (!record) {
      throw new MesaApiError(401, "UNAUTHORIZED", "Invalid API key.")
    }

    if (record.revoked_at) {
      throw new MesaApiError(401, "UNAUTHORIZED", "API key has been revoked.")
    }

    if (record.expires_at && new Date(record.expires_at).getTime() <= Date.now()) {
      throw new MesaApiError(401, "UNAUTHORIZED", "API key has expired.")
    }

    await this.store.updateApiKeyUsage(org, record.id)

    return {
      org,
      keyId: record.id,
      keyName: record.name,
      scopes: record.scopes,
      repoIds: record.repo_ids,
      embedded: false,
    }
  }

  async whoami(context: AuthContext): Promise<{
    org: Organization
    key_id: string | null
    key_name: string | null
    scopes: string[]
  }> {
    const org = await this.requireOrg(context.org)
    return {
      org: {
        id: sha256Hex(org.slug).slice(0, 32),
        slug: org.slug,
        name: org.name,
      },
      key_id: context.keyId,
      key_name: context.keyName,
      scopes: context.scopes,
    }
  }

  async getOrg(context: AuthContext, org: string): Promise<GetOrgResponse> {
    this.requireOrgScope(context, org)
    const record = await this.requireOrg(org)
    return {
      created_at: record.created_at,
      num_repos: await this.store.countRepos(org),
    }
  }

  async listApiKeys(context: AuthContext, org: string, query: ListApiKeysQuery = {}): Promise<ListApiKeysResponse> {
    this.requireAdmin(context, org)
    let keys = await this.store.listApiKeys(org)

    if (query.query) {
      const search = query.query.toLowerCase()
      keys = keys.filter((key) => (key.name ?? "").toLowerCase().includes(search))
    }

    if (query.scope) {
      const scope = query.scope
      keys = keys.filter((key) => key.scopes.includes(scope))
    }

    if (query.repo_id) {
      const repoId = query.repo_id
      keys = keys.filter((key) => key.repo_ids?.includes(repoId) ?? false)
    }

    if (query.status && query.status !== "all") {
      const now = Date.now()
      keys = keys.filter((key) => {
        if (query.status === "revoked") {
          return key.revoked_at !== null
        }

        if (query.status === "expired") {
          return key.expires_at !== null && new Date(key.expires_at).getTime() <= now
        }

        return key.revoked_at === null && (!key.expires_at || new Date(key.expires_at).getTime() > now)
      })
    }

    const page = paginate(keys, query.cursor, query.limit)
    return {
      next_cursor: page.next_cursor,
      has_more: page.has_more,
      api_keys: page.items,
    }
  }

  async createApiKey(context: AuthContext, org: string, body: CreateApiKeyBody, explicitKey?: string): Promise<CreateApiKeyResponse> {
    this.requireAdmin(context, org)
    await this.store.ensureOrg(org)

    const rawKey = explicitKey ?? `mesa_${randomHex(24)}`
    const id = randomHex(16)
    const created_at = nowIso()
    const scopes = body.scopes?.length ? body.scopes : (["read", "write"] as Scope[])
    const expires_at =
      body.expires_in_seconds !== undefined ? new Date(Date.now() + body.expires_in_seconds * 1000).toISOString() : null

    await this.store.saveApiKey({
      id,
      org_slug: org,
      name: body.name ?? null,
      key_hash: sha256Hex(rawKey),
      scopes,
      repo_ids: body.repo_ids ?? null,
      metadata: null,
      tags: normalizeTags(body.tags),
      expires_at,
    })

    return {
      id,
      key: rawKey,
      name: body.name ?? null,
      scopes,
      repo_ids: body.repo_ids ?? null,
      tags: normalizeTags(body.tags),
      created_at,
    }
  }

  async revokeApiKey(context: AuthContext, org: string, id: string) {
    this.requireAdmin(context, org)
    const record = await this.store.getApiKeyById(org, id)
    if (!record) {
      throw new MesaApiError(404, "NOT_FOUND", `API key ${id} was not found.`)
    }

    await this.store.revokeApiKey(org, id)
    return {
      success: true as const,
    }
  }

  async updateApiKey(context: AuthContext, org: string, id: string, body: UpdateApiKeyBody): Promise<UpdateApiKeyResponse> {
    this.requireAdmin(context, org)
    const record = await this.store.getApiKeyById(org, id)
    if (!record) {
      throw new MesaApiError(404, "NOT_FOUND", `API key ${id} was not found.`)
    }

    const tags = applyTagPatch(record.tags, body.tags)
    await this.store.updateApiKeyTags(org, id, tags)
    return {
      tags,
    }
  }

  async listRepos(context: AuthContext, org: string, query: ListReposQuery = {}): Promise<ListReposResponse> {
    this.requireRead(context, org)
    let repos = await this.store.listRepos(org)

    if (context.repoIds) {
      repos = repos.filter((repo) => context.repoIds?.includes(repo.id))
    }

    const tags = parseTagFilter(query.tags)
    if (Object.keys(tags).length > 0) {
      repos = repos.filter((repo) => matchesTagFilter(repo.tags, tags))
    }

    const page = paginate(repos, query.cursor, query.limit)
    return {
      next_cursor: page.next_cursor,
      has_more: page.has_more,
      repos: page.items,
    }
  }

  async createRepo(context: AuthContext, input: CreateRepoInput): Promise<Repo> {
    this.requireWrite(context, input.org)
    await this.store.ensureOrg(input.org)

    const name = input.body.name ?? `repo-${randomHex(6)}`
    const existing = await this.store.getRepoByName(input.org, name)
    if (existing) {
      throw new MesaApiError(409, "CONFLICT", `Repository ${name} already exists.`)
    }

    const repo: Repo = {
      id: randomHex(16),
      org: input.org,
      name,
      default_bookmark: input.body.default_bookmark ?? "main",
      head_change_id: ROOT_CHANGE_ID,
      created_at: nowIso(),
      tags: normalizeTags(input.body.tags),
    }

    await this.store.saveRepo(repo)
    await this.store.saveBookmark(input.org, repo.id, {
      name: repo.default_bookmark,
      change_id: ROOT_CHANGE_ID,
      is_default: true,
    })
    await this.storage.createEmptyManifest(repo.id)

    await this.emitWebhook(input.org, repo, "repo.created", {
      repo,
    } satisfies RepoCreatedPayload)

    return repo
  }

  async getRepo(context: AuthContext, org: string, repoName: string) {
    this.requireRead(context, org)
    return this.requireRepo(context, org, repoName)
  }

  async updateRepo(context: AuthContext, org: string, repoName: string, body: UpdateRepoBody) {
    this.requireWrite(context, org)
    const repo = await this.requireRepo(context, org, repoName)

    const before = {
      name: repo.name,
      default_bookmark: repo.default_bookmark,
      tags: repo.tags,
    }

    if (body.name && body.name !== repo.name) {
      const existing = await this.store.getRepoByName(org, body.name)
      if (existing && existing.id !== repo.id) {
        throw new MesaApiError(409, "CONFLICT", `Repository ${body.name} already exists.`)
      }

      repo.name = body.name
    }

    if (body.default_bookmark) {
      const previousDefault = await this.store.getBookmark(org, repo.id, repo.default_bookmark)
      const bookmark = await this.store.getBookmark(org, repo.id, body.default_bookmark)
      if (!bookmark) {
        throw new MesaApiError(404, "NOT_FOUND", `Bookmark ${body.default_bookmark} was not found.`)
      }

      if (previousDefault && previousDefault.name !== bookmark.name) {
        previousDefault.is_default = false
        await this.store.saveBookmark(org, repo.id, previousDefault)
      }

      bookmark.is_default = true
      await this.store.saveBookmark(org, repo.id, bookmark)
      repo.default_bookmark = body.default_bookmark
      repo.head_change_id = bookmark.change_id
    }

    repo.tags = applyTagPatch(repo.tags, body.tags)
    await this.store.updateRepo(repo)

    await this.emitWebhook(org, repo, "repo.updated", {
      repo,
      before,
      after: {
        name: repo.name,
        default_bookmark: repo.default_bookmark,
        tags: repo.tags,
      },
    } satisfies RepoUpdatedPayload)

    return repo
  }

  async deleteRepo(context: AuthContext, org: string, repoName: string) {
    this.requireWrite(context, org)
    const repo = await this.requireRepo(context, org, repoName)
    await this.store.deleteRepo(org, repo.id)

    await this.emitWebhook(org, repo, "repo.deleted", {
      repo,
    } satisfies RepoDeletedPayload)

    return {
      success: true as const,
    }
  }

  async bulkUpdateRepoTags(context: AuthContext, org: string, body: { repo_ids: string[]; action: "set" | "remove"; key: string; value?: string }) {
    this.requireWrite(context, org)
    let updated = 0

    for (const repoId of body.repo_ids) {
      const repo = await this.store.getRepoById(org, repoId)
      if (!repo) {
        continue
      }

      const nextTags = { ...repo.tags }
      if (body.action === "set") {
        if (body.value === undefined) {
          throw new MesaApiError(400, "INVALID_REQUEST", "Bulk tag set requires `value`.")
        }

        nextTags[body.key] = body.value
      } else {
        delete nextTags[body.key]
      }

      repo.tags = nextTags
      await this.store.updateRepo(repo)
      updated += 1
    }

    return {
      updated,
    }
  }

  async getContent(context: AuthContext, query: ContentQuery): Promise<GetContentResponse> {
    const repo = await this.requireRepo(context, query.org, query.repo)
    const changeId = query.change_id ?? repo.head_change_id
    const state = await this.getChangeMaterialization(query.org, repo.id, changeId)
    const repoPath = normalizeRepoPath(query.path)

    if (!repoPath) {
      return this.buildDirectoryResponse(state.manifest, state.conflicts, "", query.depth ?? 1)
    }

    const directEntry = state.manifest.entries[repoPath]
    if (directEntry) {
      const content = await this.storage.getBlob(directEntry.sha)
      const isConflicted = state.conflicts.some((conflict) => conflict.path === repoPath) || undefined
      const base = {
        name: basename(repoPath),
        path: repoPath,
        sha: directEntry.sha,
        is_conflicted: isConflicted,
        size: directEntry.size,
        encoding: "base64" as const,
        content: toBase64(content),
      }

      if (directEntry.type === "symlink" || directEntry.mode === "120000") {
        return { ...base, type: "symlink" as const, mode: "120000" as const }
      }

      return {
        ...base,
        type: "file" as const,
        mode: (directEntry.mode === "100755" ? "100755" : "100644") as "100644" | "100755",
      }
    }

    const hasChildren = Object.keys(state.manifest.entries).some((candidate) => candidate.startsWith(`${repoPath}/`))
    if (hasChildren) {
      return this.buildDirectoryResponse(state.manifest, state.conflicts, repoPath, query.depth ?? 1)
    }

    throw new MesaApiError(404, "NOT_FOUND", `Path ${repoPath} was not found.`)
  }

  async listBookmarks(context: AuthContext, org: string, repoName: string, query: { cursor?: string; limit?: number } = {}): Promise<ListBookmarksResponse> {
    const repo = await this.requireRepo(context, org, repoName)
    const bookmarks = await this.store.listBookmarks(org, repo.id)
    const page = paginate(bookmarks, query.cursor, query.limit)
    return {
      next_cursor: page.next_cursor,
      has_more: page.has_more,
      bookmarks: page.items,
    }
  }

  async createBookmark(context: AuthContext, input: CreateBookmarkInput) {
    const repo = await this.requireRepo(context, input.org, input.repo)
    this.requireChangeExists(input.org, repo.id, input.body.change_id)

    const existing = await this.store.getBookmark(input.org, repo.id, input.body.name)
    if (existing) {
      throw new MesaApiError(409, "CONFLICT", `Bookmark ${input.body.name} already exists.`)
    }

    const bookmark: Bookmark = {
      name: input.body.name,
      change_id: input.body.change_id,
      is_default: input.body.name === repo.default_bookmark,
    }

    await this.store.saveBookmark(input.org, repo.id, bookmark)
    await this.emitWebhook(input.org, repo, "bookmark.created", {
      bookmark: await this.toBookmarkPayload(input.org, repo.id, bookmark),
    } satisfies BookmarkCreatedPayload)
    return bookmark
  }

  async deleteBookmark(context: AuthContext, org: string, repoName: string, bookmarkName: string) {
    const repo = await this.requireRepo(context, org, repoName)
    const bookmark = await this.store.getBookmark(org, repo.id, bookmarkName)
    if (!bookmark) {
      throw new MesaApiError(404, "NOT_FOUND", `Bookmark ${bookmarkName} was not found.`)
    }

    if (bookmark.is_default) {
      throw new MesaApiError(409, "CONFLICT", "The default bookmark cannot be deleted.")
    }

    await this.store.deleteBookmark(org, repo.id, bookmarkName)
    await this.emitWebhook(org, repo, "bookmark.deleted", {
      bookmark: await this.toBookmarkPayload(org, repo.id, bookmark),
    } satisfies BookmarkDeletedPayload)
    return {
      success: true as const,
    }
  }

  async moveBookmark(context: AuthContext, input: MoveBookmarkInput) {
    const repo = await this.requireRepo(context, input.org, input.repo)
    const bookmark = await this.store.getBookmark(input.org, repo.id, input.bookmark)
    if (!bookmark) {
      throw new MesaApiError(404, "NOT_FOUND", `Bookmark ${input.bookmark} was not found.`)
    }

    this.requireChangeExists(input.org, repo.id, input.body.change_id)
    const from_change_id = bookmark.change_id
    bookmark.change_id = input.body.change_id
    await this.store.saveBookmark(input.org, repo.id, bookmark)

    if (bookmark.is_default) {
      repo.head_change_id = bookmark.change_id
      await this.store.updateRepo(repo)
    }

    await this.emitWebhook(input.org, repo, "bookmark.moved", {
      bookmark: await this.toBookmarkPayload(input.org, repo.id, bookmark),
      from: {
        change_id: from_change_id,
        commit_oid: await this.getCommitOid(input.org, repo.id, from_change_id),
      },
    } satisfies BookmarkMovedPayload)

    return {
      ...bookmark,
      from_change_id,
    }
  }

  async mergeBookmark(context: AuthContext, org: string, repoName: string, body: MergeBookmarkBody): Promise<MergeBookmarkResponse> {
    const repo = await this.requireRepo(context, org, repoName)
    const targetBookmark = await this.store.getBookmark(org, repo.id, body.target)
    const sourceBookmark = await this.store.getBookmark(org, repo.id, body.source)

    if (!targetBookmark || !sourceBookmark) {
      throw new MesaApiError(404, "NOT_FOUND", "Both target and source bookmarks must exist.")
    }

    const mergeResult = await this.mergeChanges(org, repo.id, targetBookmark.change_id, sourceBookmark.change_id, body.resolutions)
    if (mergeResult.conflicts.length > 0 && !body.allow_conflicted) {
      throw new MesaApiError(409, "MERGE_CONFLICT", "Merge produced conflicts.", {
        conflicts: mergeResult.conflicts,
      })
    }

    const change = await this.createChangeRecord(org, repo.id, {
      base_change_id: targetBookmark.change_id,
      author: ROOT_PERSON,
      committer: ROOT_PERSON,
      message: `Merge ${body.source} into ${body.target}`,
      files: [],
    }, {
      parents: [targetBookmark.change_id, sourceBookmark.change_id],
      manifest: mergeResult.manifest,
      conflicts: mergeResult.conflicts,
    })

    targetBookmark.change_id = change.id
    await this.store.saveBookmark(org, repo.id, targetBookmark)
    if (targetBookmark.is_default) {
      repo.head_change_id = change.id
      await this.store.updateRepo(repo)
    }

    if (body.delete_source) {
      await this.store.deleteBookmark(org, repo.id, sourceBookmark.name)
    }

    await this.emitWebhook(org, repo, "bookmark.merged", {
      bookmark: await this.toBookmarkPayload(org, repo.id, targetBookmark),
    } satisfies BookmarkMergedPayload)

    return {
      name: targetBookmark.name,
      change_id: targetBookmark.change_id,
      is_default: targetBookmark.is_default,
    }
  }

  async listChanges(context: AuthContext, org: string, repoName: string, query: ListChangesQuery = {}): Promise<ListChangesResponse> {
    const repo = await this.requireRepo(context, org, repoName)
    const startChangeId = query.bookmark
      ? (await this.store.getBookmark(org, repo.id, query.bookmark))?.change_id
      : repo.head_change_id

    if (!startChangeId) {
      throw new MesaApiError(404, "NOT_FOUND", "Bookmark was not found.")
    }

    const reachable = await this.collectReachableChanges(org, repo.id, startChangeId)
    const changes = reachable
      .filter((change) => change.id !== ROOT_CHANGE_ID)
      .sort((left, right) => right.updated_at.localeCompare(left.updated_at))
      .map((change) => this.toChangeSummary(change))
    const page = paginate(changes, query.cursor, query.limit)

    return {
      next_cursor: page.next_cursor,
      has_more: page.has_more,
      changes: page.items,
    }
  }

  async createChange(context: AuthContext, input: CreateChangeInput): Promise<ChangeSummary> {
    const repo = await this.requireRepo(context, input.org, input.repo)
    const change = await this.createChangeRecord(input.org, repo.id, input.body)
    await this.emitWebhook(input.org, repo, "change.created", {
      change: this.toChangeSummary(change),
    } satisfies ChangeCreatedPayload)
    return this.toChangeSummary(change)
  }

  async getChange(context: AuthContext, org: string, repoName: string, changeId: string): Promise<GetChangeResponse> {
    const repo = await this.requireRepo(context, org, repoName)
    if (changeId === ROOT_CHANGE_ID) {
      return {
        id: ROOT_CHANGE_ID,
        current_commit_oid: ROOT_COMMIT_OID,
        is_conflicted: false,
        message: "",
        author: ROOT_PERSON,
        committer: ROOT_PERSON,
        parents: [],
        created_at: repo.created_at,
        updated_at: repo.created_at,
        files: [],
        conflicts: [],
      }
    }

    const change = await this.requireChange(org, repo.id, changeId)
    const state = await this.getChangeMaterialization(org, repo.id, change.id)
    return {
      ...this.toChangeSummary(change),
      files: Object.keys(state.manifest.entries).sort(),
      conflicts: change.conflicts.map((conflict) => conflict.path),
    }
  }

  async patchChange(context: AuthContext, input: UpdateChangeInput): Promise<ChangeSummary> {
    const repo = await this.requireRepo(context, input.org, input.repo)
    const current = await this.requireChange(input.org, repo.id, input.change_id)

    if (input.body.base_commit_oid && input.body.base_commit_oid !== current.current_commit_oid) {
      throw new MesaApiError(409, "CONFLICT", "base_commit_oid does not match the current commit.")
    }

    if (current.is_conflicted && input.body.files && input.body.files.length > 0) {
      throw new MesaApiError(409, "CONFLICTED_CHANGE", "Conflicted changes require `resolutions`, not `files`.")
    }

    let manifest = (await this.getChangeMaterialization(input.org, repo.id, current.id)).manifest
    let conflicts = current.conflicts

    if (current.is_conflicted && input.body.resolutions?.length) {
      const resolved = await this.applyResolutions(input.org, repo.id, manifest, conflicts, input.body.resolutions)
      manifest = resolved.manifest
      conflicts = resolved.conflicts
    }

    if (input.body.files?.length) {
      manifest = await this.applyFileOperations(manifest, input.body.files)
    }

    const snapshot = await this.persistManifest(input.org, repo.id, manifest)
    const previous_current_commit_oid = current.current_commit_oid

    current.message = input.body.message ?? current.message
    current.author = input.body.author ?? current.author
    current.committer = input.body.committer ?? current.committer
    current.updated_at = nowIso()
    current.snapshot_id = snapshot.snapshotId
    current.current_commit_oid = this.computeCommitOid({
      repoId: repo.id,
      snapshotId: snapshot.snapshotId,
      message: current.message,
      author: current.author,
      committer: current.committer,
      parents: current.parents,
      updatedAt: current.updated_at,
    })
    current.is_conflicted = conflicts.length > 0
    current.conflicts = conflicts

    await this.store.updateChange(current)

    await this.emitWebhook(input.org, repo, "change.evolved", {
      change: this.toChangeSummary(current),
      previous_current_commit_oid,
    } satisfies ChangeEvolvedPayload)

    return this.toChangeSummary(current)
  }

  async getDiff(context: AuthContext, org: string, repoName: string, query: GetDiffQuery): Promise<GetDiffResponse> {
    const repo = await this.requireRepo(context, org, repoName)
    return this.buildDiff(org, repo.id, query)
  }

  async getUnifiedDiff(context: AuthContext, org: string, repoName: string, query: GetDiffQuery): Promise<string> {
    const repo = await this.requireRepo(context, org, repoName)
    const diff = await this.buildDiff(org, repo.id, query)
    const pieces: string[] = []

    for (const entry of diff.entries) {
      if (!entry.hunks) {
        continue
      }

      const baseState = await this.getChangeMaterialization(org, repo.id, query.base_change_id)
      const headState = await this.getChangeMaterialization(org, repo.id, query.head_change_id)
      const previous = baseState.manifest.entries[entry.path]
      const next = headState.manifest.entries[entry.path]
      const before = previous ? Buffer.from(await this.storage.getBlob(previous.sha)).toString("utf8") : ""
      const after = next ? Buffer.from(await this.storage.getBlob(next.sha)).toString("utf8") : ""
      pieces.push(createTwoFilesPatch(entry.old_path ?? entry.path, entry.path, before, after))
    }

    for (const conflict of diff.conflicted_entries) {
      pieces.push(`# CONFLICT ${conflict.path}`)
    }

    return pieces.join("\n")
  }

  async listWebhookTargets(context: AuthContext, org: string, query: { cursor?: string; limit?: number } = {}): Promise<ListWebhookTargetsResponse> {
    this.requireAdmin(context, org)
    const targets = await this.store.listWebhookTargets(org)
    const sanitized: WebhookTarget[] = targets.map((entry) => {
      const { secret: _secret, org_slug: _org, ...rest } = entry
      void _secret
      void _org
      return rest
    })
    const page = paginate(sanitized, query.cursor, query.limit)
    return {
      next_cursor: page.next_cursor,
      has_more: page.has_more,
      webhook_targets: page.items,
    }
  }

  async createWebhookTarget(context: AuthContext, org: string, body: CreateWebhookTargetBody): Promise<CreateWebhookTargetResponse> {
    this.requireAdmin(context, org)
    await this.store.ensureOrg(org)

    const events: WebhookEventName[] = body.events?.length ? [...body.events] : [...DEFAULT_EVENTS]
    const target: WebhookTargetInternal = {
      id: randomHex(16),
      org_slug: org,
      name: body.name ?? null,
      url: body.url,
      events,
      repo_ids: body.repo_ids ?? null,
      secret: `whsec_${randomHex(24)}`,
      created_at: nowIso(),
      updated_at: nowIso(),
    }

    await this.store.saveWebhookTarget(target)
    const { secret, org_slug: _orgSlug, ...publicTarget } = target
    void _orgSlug
    return {
      ...publicTarget,
      secret,
    }
  }

  async getWebhookTarget(context: AuthContext, org: string, targetId: string): Promise<WebhookTarget> {
    this.requireAdmin(context, org)
    const target = await this.store.getWebhookTarget(org, targetId)
    if (!target) {
      throw new MesaApiError(404, "NOT_FOUND", `Webhook target ${targetId} was not found.`)
    }

    const { secret: _secret, org_slug: _orgSlug, ...publicTarget } = target
    void _secret
    void _orgSlug
    return publicTarget
  }

  async updateWebhookTarget(context: AuthContext, org: string, targetId: string, body: UpdateWebhookTargetBody): Promise<WebhookTarget> {
    this.requireAdmin(context, org)
    const target = await this.store.getWebhookTarget(org, targetId)
    if (!target) {
      throw new MesaApiError(404, "NOT_FOUND", `Webhook target ${targetId} was not found.`)
    }

    target.name = body.name !== undefined ? body.name : target.name
    target.url = body.url ?? target.url
    target.events = body.events ? [...body.events] : target.events
    target.repo_ids = body.repo_ids !== undefined ? body.repo_ids : target.repo_ids
    target.updated_at = nowIso()

    await this.store.updateWebhookTarget(target)
    const { secret: _secret, org_slug: _orgSlug, ...publicTarget } = target
    void _secret
    void _orgSlug
    return publicTarget
  }

  async deleteWebhookTarget(context: AuthContext, org: string, targetId: string) {
    this.requireAdmin(context, org)
    const target = await this.store.getWebhookTarget(org, targetId)
    if (!target) {
      throw new MesaApiError(404, "NOT_FOUND", `Webhook target ${targetId} was not found.`)
    }

    await this.store.deleteWebhookTarget(org, targetId)
    return {
      success: true as const,
    }
  }

  on<T extends WebhookEventName>(names: T | T[], handler: WebhookHandler<T>) {
    for (const name of Array.isArray(names) ? names : [names]) {
      const set = this.webhookHandlers.get(name) ?? new Set()
      set.add(handler as WebhookHandler)
      this.webhookHandlers.set(name, set)
    }
  }

  async receive(request: Request) {
    if (!this.options.webhookSecret) {
      throw new MissingWebhookSecretError()
    }

    const signature = request.headers.get(SIGNATURE_HEADER)
    if (!signature) {
      throw new MesaWebhookVerificationError("Missing webhook signature.")
    }

    const rawBody = await request.text()
    this.verifyWebhookSignature(this.options.webhookSecret, signature, rawBody)
    const event = JSON.parse(rawBody) as WebhookEvent
    const handlers = this.webhookHandlers.get(event.type) ?? new Set()
    await Promise.all(Array.from(handlers).map((handler) => handler(event as never)))
  }

  verifyWebhookSignature(secret: string, header: string, rawBody: string) {
    const parts = Object.fromEntries(
      header.split(",").map((entry) => {
        const [key, value] = entry.trim().split("=", 2)
        return [key, value]
      }),
    )
    const timestamp = Number(parts.t)
    const signature = parts.sha256

    if (!Number.isFinite(timestamp) || !signature) {
      throw new MesaWebhookVerificationError("Malformed webhook signature.")
    }

    if (Math.abs(Date.now() - timestamp * 1000) > 300_000) {
      throw new MesaWebhookVerificationError("Webhook timestamp is outside the allowed window.")
    }

    const expected = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex")
    if (expected !== signature) {
      throw new MesaWebhookVerificationError("Webhook signature verification failed.")
    }
  }

  private requireOrgScope(context: AuthContext, org: string) {
    if (!context.embedded && context.org !== org) {
      throw new MesaApiError(403, "FORBIDDEN", `API key is not scoped to organization ${org}.`)
    }
  }

  private requireRead(context: AuthContext, org: string) {
    this.requireOrgScope(context, org)
    if (!context.scopes.includes("read") && !context.scopes.includes("write") && !context.scopes.includes("admin")) {
      throw new MesaApiError(403, "FORBIDDEN", "Read scope is required.")
    }
  }

  private requireWrite(context: AuthContext, org: string) {
    this.requireOrgScope(context, org)
    if (!context.scopes.includes("write") && !context.scopes.includes("admin")) {
      throw new MesaApiError(403, "FORBIDDEN", "Write scope is required.")
    }
  }

  private requireAdmin(context: AuthContext, org: string) {
    this.requireOrgScope(context, org)
    if (!context.scopes.includes("admin")) {
      throw new MesaApiError(403, "FORBIDDEN", "Admin scope is required.")
    }
  }

  private async requireOrg(org: string) {
    return (await this.store.getOrg(org)) ?? this.store.ensureOrg(org)
  }

  private async requireRepo(context: AuthContext, org: string, repoName: string) {
    this.requireRead(context, org)
    const repo = await this.store.getRepoByName(org, repoName)
    if (!repo) {
      throw new MesaApiError(404, "NOT_FOUND", `Repository ${repoName} was not found.`)
    }

    if (context.repoIds && !context.repoIds.includes(repo.id)) {
      throw new MesaApiError(403, "FORBIDDEN", `API key is not scoped to repository ${repoName}.`)
    }

    return repo
  }

  private async requireChange(org: string, repoId: string, changeId: string) {
    const change = await this.store.getChange(org, repoId, changeId)
    if (!change) {
      throw new MesaApiError(404, "NOT_FOUND", `Change ${changeId} was not found.`)
    }

    return change
  }

  private async requireChangeExists(org: string, repoId: string, changeId: string) {
    if (changeId === ROOT_CHANGE_ID) {
      return
    }

    await this.requireChange(org, repoId, changeId)
  }

  private async getCommitOid(org: string, repoId: string, changeId: string) {
    if (changeId === ROOT_CHANGE_ID) {
      return ROOT_COMMIT_OID
    }

    return (await this.requireChange(org, repoId, changeId)).current_commit_oid
  }

  private toChangeSummary(change: ChangeRecord): ChangeSummary {
    return {
      id: change.id,
      current_commit_oid: change.current_commit_oid,
      is_conflicted: change.is_conflicted,
      message: change.message,
      author: change.author,
      committer: change.committer,
      parents: change.parents,
      created_at: change.created_at,
      updated_at: change.updated_at,
    }
  }

  private async toBookmarkPayload(org: string, repoId: string, bookmark: Bookmark) {
    return {
      name: bookmark.name,
      is_default: bookmark.is_default,
      change_id: bookmark.change_id,
      commit_oid: await this.getCommitOid(org, repoId, bookmark.change_id),
    }
  }

  private async getChangeMaterialization(org: string, repoId: string, changeId: string): Promise<ChangeMaterialization> {
    if (changeId === ROOT_CHANGE_ID) {
      return {
        manifest: {
          created_at: nowIso(),
          entries: {},
        },
        conflicts: [],
      }
    }

    const change = await this.requireChange(org, repoId, changeId)
    const snapshot = await this.store.getSnapshot(org, repoId, change.snapshot_id)
    if (!snapshot) {
      throw new MesaApiError(500, "SNAPSHOT_MISSING", `Snapshot ${change.snapshot_id} is missing.`)
    }

    return {
      manifest: await this.storage.getManifest(snapshot.manifest_key),
      conflicts: change.conflicts,
    }
  }

  private async persistManifest(org: string, repoId: string, manifest: SnapshotManifest) {
    const persisted = await this.storage.putManifest(repoId, manifest)
    const existing = await this.store.getSnapshot(org, repoId, persisted.snapshotId)
    if (!existing) {
      await this.store.saveSnapshot({
        id: persisted.snapshotId,
        org_slug: org,
        repo_id: repoId,
        manifest_key: persisted.key,
        file_count: Object.keys(manifest.entries).length,
        created_at: nowIso(),
      })
    }

    return persisted
  }

  private async createChangeRecord(
    org: string,
    repoId: string,
    body: CreateChangeBody,
    prepared?: {
      parents?: string[]
      manifest?: SnapshotManifest
      conflicts?: ConflictRecord[]
    },
  ): Promise<ChangeRecord> {
    await this.requireChangeExists(org, repoId, body.base_change_id)
    const base = prepared?.manifest ?? (await this.getChangeMaterialization(org, repoId, body.base_change_id)).manifest
    const manifest = prepared?.manifest ?? (body.files?.length ? await this.applyFileOperations(base, body.files) : base)
    const conflicts = prepared?.conflicts ?? []
    const snapshot = await this.persistManifest(org, repoId, manifest)
    const created_at = nowIso()

    const change: ChangeRecord = {
      id: randomHex(16),
      org_slug: org,
      repo_id: repoId,
      message: body.message ?? "",
      author: ensurePerson(body.author, "Mesa Agent", "agent@mesa.local"),
      committer: ensurePerson(body.committer, "Mesa Agent", "agent@mesa.local"),
      parents: prepared?.parents ?? [body.base_change_id],
      created_at,
      updated_at: created_at,
      snapshot_id: snapshot.snapshotId,
      current_commit_oid: this.computeCommitOid({
        repoId,
        snapshotId: snapshot.snapshotId,
        message: body.message ?? "",
        author: ensurePerson(body.author, "Mesa Agent", "agent@mesa.local"),
        committer: ensurePerson(body.committer, "Mesa Agent", "agent@mesa.local"),
        parents: prepared?.parents ?? [body.base_change_id],
        updatedAt: created_at,
      }),
      is_conflicted: conflicts.length > 0,
      conflicts,
    }

    await this.store.saveChange(change)
    return change
  }

  private computeCommitOid(input: {
    repoId: string
    snapshotId: string
    message: string
    author: Person
    committer: Person
    parents: string[]
    updatedAt: string
  }) {
    return sha256Hex(
      stableStringify({
        repoId: input.repoId,
        snapshotId: input.snapshotId,
        message: input.message,
        author: input.author,
        committer: input.committer,
        parents: input.parents,
        updatedAt: input.updatedAt,
      }),
    )
  }

  private async applyFileOperations(manifest: SnapshotManifest, operations: CreateChangeBody["files"] = []) {
    const nextEntries = { ...manifest.entries }

    for (const operation of operations) {
      const repoPath = normalizeRepoPath(operation.path)
      if ("action" in operation && operation.action === "delete") {
        delete nextEntries[repoPath]
        continue
      }

      const bytes = fromBase64(operation.content)
      const stored = await this.storage.putBlob(bytes)
      const mode = operation.mode ?? "100644"
      nextEntries[repoPath] = {
        type: mode === "120000" ? "symlink" : "file",
        sha: stored.sha,
        size: stored.size,
        mode,
      }
    }

    return {
      created_at: nowIso(),
      entries: nextEntries,
    } satisfies SnapshotManifest
  }

  private async mergeChanges(org: string, repoId: string, targetChangeId: string, sourceChangeId: string, resolutions: Resolution[] = []) {
    const baseChangeId = await this.findMergeBase(org, repoId, targetChangeId, sourceChangeId)
    const base = (await this.getChangeMaterialization(org, repoId, baseChangeId)).manifest
    const target = (await this.getChangeMaterialization(org, repoId, targetChangeId)).manifest
    const source = (await this.getChangeMaterialization(org, repoId, sourceChangeId)).manifest
    const paths = new Set([...Object.keys(base.entries), ...Object.keys(target.entries), ...Object.keys(source.entries)])
    const entries: Record<string, ManifestEntry> = {}
    const conflicts: ConflictRecord[] = []

    for (const path of paths) {
      const baseEntry = base.entries[path]
      const targetEntry = target.entries[path]
      const sourceEntry = source.entries[path]

      if (entryEquals(targetEntry, sourceEntry)) {
        if (targetEntry) {
          entries[path] = targetEntry
        }
        continue
      }

      if (entryEquals(baseEntry, targetEntry)) {
        if (sourceEntry) {
          entries[path] = sourceEntry
        }
        continue
      }

      if (entryEquals(baseEntry, sourceEntry)) {
        if (targetEntry) {
          entries[path] = targetEntry
        }
        continue
      }

      if (targetEntry) {
        entries[path] = targetEntry
      } else if (sourceEntry) {
        entries[path] = sourceEntry
      }

      conflicts.push(await this.buildConflictRecord(path, baseEntry, targetEntry, sourceEntry))
    }

    const resolved = await this.applyResolutions(org, repoId, { created_at: nowIso(), entries }, conflicts, resolutions)
    return resolved
  }

  private async buildConflictRecord(path: string, baseEntry: ManifestEntry | undefined, targetEntry: ManifestEntry | undefined, sourceEntry: ManifestEntry | undefined): Promise<ConflictRecord> {
    const baseBytes = baseEntry ? await this.storage.getBlob(baseEntry.sha) : null
    const targetBytes = targetEntry ? await this.storage.getBlob(targetEntry.sha) : null
    const sourceBytes = sourceEntry ? await this.storage.getBlob(sourceEntry.sha) : null

    return {
      path,
      hunks: [
        {
          hunk_id: "full-file",
          old_start: 1,
          old_lines: baseBytes ? Buffer.from(baseBytes).toString("utf8").split("\n").length : 0,
          new_start: 1,
          new_lines: Math.max(
            targetBytes ? Buffer.from(targetBytes).toString("utf8").split("\n").length : 0,
            sourceBytes ? Buffer.from(sourceBytes).toString("utf8").split("\n").length : 0,
          ),
          target: targetBytes ? { content: toBase64(targetBytes) } : null,
          base: baseBytes ? { content: toBase64(baseBytes) } : null,
          source: sourceBytes ? { content: toBase64(sourceBytes) } : null,
        },
      ],
      size_bytes: Math.max(baseEntry?.size ?? 0, targetEntry?.size ?? 0, sourceEntry?.size ?? 0),
      omitted_reason: null,
    }
  }

  private async applyResolutions(org: string, repoId: string, manifest: SnapshotManifest, conflicts: ConflictRecord[], resolutions: Resolution[]) {
    if (conflicts.length === 0 || resolutions.length === 0) {
      return {
        manifest,
        conflicts,
      }
    }

    const nextEntries = { ...manifest.entries }
    const remaining = [...conflicts]

    for (const resolution of resolutions) {
      const conflictIndex = remaining.findIndex((entry) => entry.path === normalizeRepoPath(resolution.path))
      if (conflictIndex === -1) {
        continue
      }

      const conflict = remaining[conflictIndex]
      const repoPath = normalizeRepoPath(conflict.path)
      let bytes: Uint8Array | null = null

      if ("hunks" in resolution) {
        const hunk = resolution.hunks.find((entry) => entry.hunk_id === "full-file")
        if (!hunk) {
          continue
        }

        if (hunk.content) {
          bytes = fromBase64(hunk.content)
        } else if (hunk.take) {
          const side = conflict.hunks[0][hunk.take]
          bytes = side ? fromBase64(side.content) : null
        }
      } else if (resolution.content) {
        bytes = fromBase64(resolution.content)
      } else if (resolution.take) {
        const side = conflict.hunks[0][resolution.take]
        bytes = side ? fromBase64(side.content) : null
      }

      if (bytes === null) {
        delete nextEntries[repoPath]
      } else {
        const stored = await this.storage.putBlob(bytes)
        const existing = nextEntries[repoPath]
        nextEntries[repoPath] = {
          type: existing?.type ?? "file",
          sha: stored.sha,
          size: stored.size,
          mode: existing?.mode === "120000" ? "120000" : "100644",
        }
      }

      remaining.splice(conflictIndex, 1)
    }

    return {
      manifest: {
        created_at: nowIso(),
        entries: nextEntries,
      },
      conflicts: remaining,
    }
  }

  private async findMergeBase(org: string, repoId: string, left: string, right: string) {
    const leftAncestors = new Set((await this.collectReachableChanges(org, repoId, left)).map((change) => change.id))
    const rightChanges = await this.collectReachableChanges(org, repoId, right)
    const match = rightChanges.find((change) => leftAncestors.has(change.id))
    return match?.id ?? ROOT_CHANGE_ID
  }

  private async collectReachableChanges(org: string, repoId: string, startChangeId: string): Promise<ChangeRecord[]> {
    if (startChangeId === ROOT_CHANGE_ID) {
      return []
    }

    const all = await this.store.listChanges(org, repoId)
    const byId = new Map(all.map((change) => [change.id, change]))
    const queue = [startChangeId]
    const seen = new Set<string>()
    const reachable: ChangeRecord[] = []

    while (queue.length > 0) {
      const current = queue.shift()!
      if (seen.has(current) || current === ROOT_CHANGE_ID) {
        continue
      }

      seen.add(current)
      const change = byId.get(current)
      if (!change) {
        continue
      }

      reachable.push(change)
      queue.push(...change.parents)
    }

    return reachable
  }

  private async buildDiff(org: string, repoId: string, query: GetDiffQuery): Promise<GetDiffResponse> {
    const base = await this.getChangeMaterialization(org, repoId, query.base_change_id)
    const head = await this.getChangeMaterialization(org, repoId, query.head_change_id)
    const allPaths = new Set([...Object.keys(base.manifest.entries), ...Object.keys(head.manifest.entries)])
    const conflictedPaths = new Set(head.conflicts.map((conflict) => conflict.path))
    const entries: DiffEntry[] = []
    const conflicted_entries: ConflictedDiffEntry[] = []
    let additions = 0
    let deletions = 0
    let changes = 0

    for (const conflict of head.conflicts) {
      conflicted_entries.push({
        path: conflict.path,
        hunks: conflict.hunks,
        size_bytes: conflict.size_bytes,
        omitted_reason: conflict.omitted_reason ?? null,
      })
    }

    for (const entryPath of allPaths) {
      const before = base.manifest.entries[entryPath]
      const after = head.manifest.entries[entryPath]

      if (entryEquals(before, after)) {
        continue
      }

      if (conflictedPaths.has(entryPath)) {
        continue
      }

      let status: DiffEntry["status"] = "modified"
      if (!before && after) {
        status = "added"
      } else if (before && !after) {
        status = "deleted"
      }

      const beforeBytes = before ? await this.storage.getBlob(before.sha) : null
      const afterBytes = after ? await this.storage.getBlob(after.sha) : null
      const bytes = afterBytes ?? beforeBytes ?? new Uint8Array()
      const binary = !isTextLike(bytes)
      const hunks = binary
        ? null
        : this.mapDiffHunks(
            diffLines(
              beforeBytes ? Buffer.from(beforeBytes).toString("utf8") : "",
              afterBytes ? Buffer.from(afterBytes).toString("utf8") : "",
            ),
          )

      additions += hunks ? hunks.reduce((sum, hunk) => sum + hunk.lines.filter((line) => line.kind === "added").length, 0) : 0
      deletions += hunks ? hunks.reduce((sum, hunk) => sum + hunk.lines.filter((line) => line.kind === "deleted").length, 0) : 0
      changes += 1

      entries.push({
        path: entryPath,
        status,
        old_path: null,
        size_bytes: after?.size ?? before?.size ?? 0,
        is_conflicted: false,
        omitted_reason: binary ? "binary" : null,
        hunks,
        conflict_hunks: null,
      })
    }

    const filteredEntries =
      query.conflicts === "only"
        ? []
        : entries
    const filteredConflicts =
      query.conflicts === "exclude"
        ? []
        : conflicted_entries

    return {
      base_change_id: query.base_change_id,
      head_change_id: query.head_change_id,
      stats: {
        entries: filteredEntries.length,
        additions,
        deletions,
        changes,
        conflicted_entries: filteredConflicts.length,
        conflicted_hunks: filteredConflicts.reduce((sum, entry) => sum + entry.hunks.length, 0),
      },
      truncated: false,
      entries: filteredEntries,
      conflicted_entries: filteredConflicts,
    }
  }

  private mapDiffHunks(parts: ReturnType<typeof diffLines>): DiffHunk[] {
    const hunks: DiffHunk[] = []
    let oldLine = 1
    let newLine = 1
    let current: DiffHunk | null = null

    for (const part of parts) {
      const lines = part.value.split("\n")
      const normalizedLines = lines.at(-1) === "" ? lines.slice(0, -1) : lines

      if (!part.added && !part.removed) {
        if (current) {
          current.lines.push(...normalizedLines.map((text) => ({ kind: "context" as const, text })))
          current.old_lines += normalizedLines.length
          current.new_lines += normalizedLines.length
          oldLine += normalizedLines.length
          newLine += normalizedLines.length
          continue
        }

        oldLine += normalizedLines.length
        newLine += normalizedLines.length
        continue
      }

      if (!current) {
        current = {
          old_start: oldLine,
          old_lines: 0,
          new_start: newLine,
          new_lines: 0,
          lines: [],
        }
        hunks.push(current)
      }

      if (part.added) {
        current.lines.push(...normalizedLines.map((text) => ({ kind: "added" as const, text })))
        current.new_lines += normalizedLines.length
        newLine += normalizedLines.length
        continue
      }

      current.lines.push(...normalizedLines.map((text) => ({ kind: "deleted" as const, text })))
      current.old_lines += normalizedLines.length
      oldLine += normalizedLines.length
    }

    return hunks
  }

  private buildDirectoryResponse(manifest: SnapshotManifest, conflicts: ConflictRecord[], repoPath: string, depth: number): GetContentResponse {
    const prefix = repoPath ? `${repoPath}/` : ""
    const directEntries = new Map<string, { type: "dir" } | { type: "file" | "symlink"; entry: ManifestEntry }>()

    for (const [entryPath, entry] of Object.entries(manifest.entries)) {
      if (!entryPath.startsWith(prefix)) {
        continue
      }

      const remainder = entryPath.slice(prefix.length)
      if (!remainder) {
        continue
      }

      const [head] = remainder.split("/", 1)
      if (!head) {
        continue
      }

      if (remainder.includes("/") && depth > 0) {
        directEntries.set(head, { type: "dir" })
        continue
      }

      if (!remainder.includes("/")) {
        directEntries.set(head, { type: entry.type, entry })
      }
    }

    const entries: DirectoryEntry[] = Array.from(directEntries.entries())
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([name, value]): DirectoryEntry => {
        const fullPath = joinRepoPath(repoPath, name)
        if (value.type === "dir") {
          return {
            type: "dir",
            name,
            path: fullPath,
            sha: sha256Hex(fullPath),
          }
        }

        if (value.type === "symlink" || value.entry.mode === "120000") {
          return {
            type: "symlink",
            name,
            path: fullPath,
            sha: value.entry.sha,
            size: value.entry.size,
            mode: "120000",
          }
        }

        return {
          type: "file",
          name,
          path: fullPath,
          sha: value.entry.sha,
          size: value.entry.size,
          mode: value.entry.mode === "100755" ? "100755" : "100644",
        }
      })

    return {
      type: "dir",
      name: repoPath ? basename(repoPath) : "",
      path: repoPath,
      sha: sha256Hex(stableStringify(entries)),
      child_count: entries.length,
      entries,
    }
  }

  private async emitWebhook<T extends WebhookEventName>(
    org: string,
    repo: Repo | null,
    type: T,
    data: Extract<WebhookEvent, { type: T }>["data"],
  ) {
    const handlers = this.webhookHandlers.get(type)
    const organization = await this.requireOrg(org)
    const event: Extract<WebhookEvent, { type: T }> = {
      id: randomHex(16),
      occurred_at: nowIso(),
      organization: {
        id: sha256Hex(organization.slug).slice(0, 32),
        slug: organization.slug,
        name: organization.name,
      },
      repository: repo
        ? {
            id: repo.id,
            name: repo.name,
            url: this.repoUrl(org, repo.name),
          }
        : null,
      type,
      data,
    } as Extract<WebhookEvent, { type: T }>

    if (handlers?.size) {
      await Promise.allSettled(Array.from(handlers).map((handler) => handler(event)))
    }

    const targets = await this.store.listWebhookTargets(org)
    await Promise.allSettled(
      targets
        .filter((target) => target.events.includes(type))
        .filter((target) => (target.repo_ids ? (repo ? target.repo_ids.includes(repo.id) : false) : true))
        .map(async (target) => {
          const rawBody = JSON.stringify(event)
          const timestamp = Math.floor(Date.now() / 1000)

          try {
            const response = await this.options.fetch(target.url, {
              method: "POST",
              headers: {
                "content-type": "application/json",
                ...(this.options.userAgent ? { "user-agent": this.options.userAgent } : {}),
                [SIGNATURE_HEADER]: sign(target.secret, timestamp, rawBody),
              },
              body: rawBody,
            })

            await this.store.saveWebhookDelivery({
              id: randomHex(16),
              org_slug: org,
              target_id: target.id,
              event_id: event.id,
              event_type: type,
              response_status: response.status,
              response_body: await response.text(),
              error_message: null,
              created_at: nowIso(),
            })
          } catch (error) {
            await this.store.saveWebhookDelivery({
              id: randomHex(16),
              org_slug: org,
              target_id: target.id,
              event_id: event.id,
              event_type: type,
              response_status: null,
              response_body: null,
              error_message: error instanceof Error ? error.message : "Unknown webhook delivery error.",
              created_at: nowIso(),
            })
          }
        }),
    )
  }

  private repoUrl(org: string, repo: string) {
    const base = this.options.publicBaseUrl?.replace(/\/+$/, "")
    return base ? `${base}/${org}/${repo}` : `mesa://${org}/${repo}`
  }
}

export { SIGNATURE_HEADER }
