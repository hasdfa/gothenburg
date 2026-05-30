import { MissingWebhookSecretError, OrgResolutionError } from "./errors.js"
import { SIGNATURE_HEADER, sign } from "./engine.js"
import { createMesaHttpHandler } from "./http.js"
import { MesaFileSystem } from "./filesystem.js"
import type {
  CreateApiKeyBody,
  CreateChangeBody,
  CreateRepoBody,
  CreateWebhookTargetBody,
  FsMountOptions,
  GetDiffQuery,
  ListApiKeysQuery,
  ListChangesQuery,
  ListReposQuery,
  MesaOptions,
  MoveBookmarkBody,
  Resolution,
  UpdateApiKeyBody,
  UpdateChangeBody,
  UpdateRepoBody,
  UpdateWebhookTargetBody,
  WebhookEventName,
  WebhookHandler,
} from "./types.js"
import { MesaEngine as Engine } from "./engine.js"

type ListBookmarksQuery = { cursor?: string; limit?: number }
type ListWebhookTargetsQuery = { cursor?: string; limit?: number }

const noop = () => {}

export class Mesa {
  readonly apiKey = ""
  readonly apiUrl: string
  readonly vcsUrl: string
  readonly raw: {
    whoami: (options?: { path?: never; query?: never; body?: never }) => Promise<Awaited<ReturnType<Engine["whoami"]>>>
    getOrg: (options: { path: { org: string } }) => Promise<Awaited<ReturnType<Engine["getOrg"]>>>
    listApiKeys: (options: { path: { org: string }; query?: ListApiKeysQuery }) => Promise<Awaited<ReturnType<Engine["listApiKeys"]>>>
    createApiKey: (options: { path: { org: string }; body: CreateApiKeyBody }) => Promise<Awaited<ReturnType<Engine["createApiKey"]>>>
    revokeApiKey: (options: { path: { org: string; id: string } }) => Promise<Awaited<ReturnType<Engine["revokeApiKey"]>>>
    updateApiKey: (options: { path: { org: string; id: string }; body: UpdateApiKeyBody }) => Promise<Awaited<ReturnType<Engine["updateApiKey"]>>>
    listRepos: (options: { path: { org: string }; query?: ListReposQuery }) => Promise<Awaited<ReturnType<Engine["listRepos"]>>>
    createRepo: (options: { path: { org: string }; body: CreateRepoBody }) => Promise<Awaited<ReturnType<Engine["createRepo"]>>>
    getRepo: (options: { path: { org: string; repo: string } }) => Promise<Awaited<ReturnType<Engine["getRepo"]>>>
    updateRepo: (options: { path: { org: string; repo: string }; body: UpdateRepoBody }) => Promise<Awaited<ReturnType<Engine["updateRepo"]>>>
    deleteRepo: (options: { path: { org: string; repo: string } }) => Promise<Awaited<ReturnType<Engine["deleteRepo"]>>>
    bulkUpdateRepoTags: (options: { path: { org: string }; body: { repo_ids: string[]; action: "set" | "remove"; key: string; value?: string } }) => Promise<Awaited<ReturnType<Engine["bulkUpdateRepoTags"]>>>
    getContent: (options: { path: { org: string; repo: string }; query?: { change_id?: string; path?: string; depth?: number } }) => Promise<Awaited<ReturnType<Engine["getContent"]>>>
    listBookmarks: (options: { path: { org: string; repo: string }; query?: ListBookmarksQuery }) => Promise<Awaited<ReturnType<Engine["listBookmarks"]>>>
    createBookmark: (options: { path: { org: string; repo: string }; body: { name: string; change_id: string } }) => Promise<Awaited<ReturnType<Engine["createBookmark"]>>>
    deleteBookmark: (options: { path: { org: string; repo: string; bookmark: string } }) => Promise<Awaited<ReturnType<Engine["deleteBookmark"]>>>
    moveBookmark: (options: { path: { org: string; repo: string; bookmark: string }; body: MoveBookmarkBody }) => Promise<Awaited<ReturnType<Engine["moveBookmark"]>>>
    mergeBookmark: (options: { path: { org: string; repo: string }; body: { target: string; source: string; delete_source?: boolean; allow_conflicted?: boolean; resolutions?: Resolution[] } }) => Promise<Awaited<ReturnType<Engine["mergeBookmark"]>>>
    listChanges: (options: { path: { org: string; repo: string }; query?: ListChangesQuery }) => Promise<Awaited<ReturnType<Engine["listChanges"]>>>
    createChange: (options: { path: { org: string; repo: string }; body: CreateChangeBody }) => Promise<Awaited<ReturnType<Engine["createChange"]>>>
    getChange: (options: { path: { org: string; repo: string; change_id: string } }) => Promise<Awaited<ReturnType<Engine["getChange"]>>>
    updateChange: (options: { path: { org: string; repo: string; change_id: string }; body: UpdateChangeBody }) => Promise<Awaited<ReturnType<Engine["patchChange"]>>>
    getDiff: (options: { path: { org: string; repo: string }; query: GetDiffQuery }) => Promise<Awaited<ReturnType<Engine["getDiff"]>>>
    listWebhookTargets: (options: { path: { org: string }; query?: ListWebhookTargetsQuery }) => Promise<Awaited<ReturnType<Engine["listWebhookTargets"]>>>
    createWebhookTarget: (options: { path: { org: string }; body: CreateWebhookTargetBody }) => Promise<Awaited<ReturnType<Engine["createWebhookTarget"]>>>
    getWebhookTarget: (options: { path: { org: string; webhookTargetId: string } }) => Promise<Awaited<ReturnType<Engine["getWebhookTarget"]>>>
    updateWebhookTarget: (options: { path: { org: string; webhookTargetId: string }; body: UpdateWebhookTargetBody }) => Promise<Awaited<ReturnType<Engine["updateWebhookTarget"]>>>
    deleteWebhookTarget: (options: { path: { org: string; webhookTargetId: string } }) => Promise<Awaited<ReturnType<Engine["deleteWebhookTarget"]>>>
  }
  readonly org: {
    get: (input?: { org?: string }) => Promise<Awaited<ReturnType<Engine["getOrg"]>>>
  }
  readonly apiKeys: {
    list: (input?: ListApiKeysQuery & { org?: string }) => Promise<Awaited<ReturnType<Engine["listApiKeys"]>>>
    create: (input: CreateApiKeyBody & { org?: string }) => Promise<Awaited<ReturnType<Engine["createApiKey"]>>>
    revoke: (input: { id: string; org?: string }) => Promise<Awaited<ReturnType<Engine["revokeApiKey"]>>>
  }
  readonly repos: {
    list: (input?: ListReposQuery & { org?: string }) => Promise<Awaited<ReturnType<Engine["listRepos"]>>>
    create: (input: CreateRepoBody & { org?: string }) => Promise<Awaited<ReturnType<Engine["createRepo"]>>>
    get: (input: { repo: string; org?: string }) => Promise<Awaited<ReturnType<Engine["getRepo"]>>>
    update: (input: UpdateRepoBody & { repo: string; org?: string }) => Promise<Awaited<ReturnType<Engine["updateRepo"]>>>
    delete: (input: { repo: string; org?: string }) => Promise<Awaited<ReturnType<Engine["deleteRepo"]>>>
  }
  readonly content: {
    get: (input: { repo: string; change_id?: string; path?: string; depth?: number; org?: string }) => Promise<Awaited<ReturnType<Engine["getContent"]>>>
  }
  readonly bookmarks: {
    list: (input: { repo: string; cursor?: string; limit?: number; org?: string }) => Promise<Awaited<ReturnType<Engine["listBookmarks"]>>>
    create: (input: { repo: string; name: string; change_id: string; org?: string }) => Promise<Awaited<ReturnType<Engine["createBookmark"]>>>
    delete: (input: { repo: string; bookmark: string; org?: string }) => Promise<Awaited<ReturnType<Engine["deleteBookmark"]>>>
    move: (input: { repo: string; bookmark: string; change_id: string; org?: string }) => Promise<Awaited<ReturnType<Engine["moveBookmark"]>>>
    merge: (input: { repo: string; target: string; source: string; delete_source?: boolean; allow_conflicted?: boolean; resolutions?: Resolution[]; org?: string }) => Promise<Awaited<ReturnType<Engine["mergeBookmark"]>>>
  }
  readonly changes: {
    list: (input: { repo: string; bookmark?: string; cursor?: string; limit?: number; org?: string }) => Promise<Awaited<ReturnType<Engine["listChanges"]>>>
    create: (input: CreateChangeBody & { repo: string; org?: string }) => Promise<Awaited<ReturnType<Engine["createChange"]>>>
    get: (input: { repo: string; change_id: string; org?: string }) => Promise<Awaited<ReturnType<Engine["getChange"]>>>
    patch: (input: UpdateChangeBody & { repo: string; change_id: string; org?: string }) => Promise<Awaited<ReturnType<Engine["patchChange"]>>>
  }
  readonly diffs: {
    get: (input: GetDiffQuery & { repo: string; org?: string }) => Promise<Awaited<ReturnType<Engine["getDiff"]>>>
  }
  readonly webhookTargets: {
    list: (input?: { cursor?: string; limit?: number; org?: string }) => Promise<Awaited<ReturnType<Engine["listWebhookTargets"]>>>
    create: (input: CreateWebhookTargetBody & { org?: string }) => Promise<Awaited<ReturnType<Engine["createWebhookTarget"]>>>
    update: (input: UpdateWebhookTargetBody & { webhookTargetId: string; org?: string }) => Promise<Awaited<ReturnType<Engine["updateWebhookTarget"]>>>
    delete: (input: { webhookTargetId: string; org?: string }) => Promise<Awaited<ReturnType<Engine["deleteWebhookTarget"]>>>
  }
  readonly webhooks: {
    on: <T extends WebhookEventName>(name: T | T[], fn: WebhookHandler<T>) => void
    receive: (request: Request) => Promise<void>
  }
  readonly fs: {
    mount: (options: FsMountOptions) => Promise<MesaFileSystem>
  }
  private readonly defaultOrg: string
  private readonly enginePromise: Promise<Engine>

  constructor(private readonly options: MesaOptions = {}) {
    this.defaultOrg = options.org ?? process.env.MESA_DEFAULT_ORG ?? "default"
    this.apiUrl = options.publicBaseUrl ?? process.env.MESA_PUBLIC_BASE_URL ?? "http://localhost:3001"
    this.vcsUrl = this.apiUrl

    const storage = options.storage ?? {
      provider: "s3" as const,
      bucket: process.env.MESA_S3_BUCKET ?? "",
      region: process.env.AWS_REGION ?? "us-east-1",
      endpoint: process.env.MESA_S3_ENDPOINT,
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      sessionToken: process.env.AWS_SESSION_TOKEN,
      forcePathStyle: process.env.MESA_S3_FORCE_PATH_STYLE === "true",
      prefix: process.env.MESA_S3_PREFIX,
    }

    if (!storage.bucket) {
      throw new OrgResolutionError("Mesa requires `storage.bucket` or MESA_S3_BUCKET.")
    }

    const database = options.database ?? (
      process.env.MESA_DB_URL
        ? { provider: "sqlite" as const, url: process.env.MESA_DB_URL }
        : { provider: "sqlite" as const, url: "file:./.mesa/metadata.sqlite" }
    )

    this.enginePromise = Engine.create({
      defaultOrg: this.defaultOrg,
      storage,
      database,
      fetch: options.fetch ?? globalThis.fetch,
      publicBaseUrl: options.publicBaseUrl ?? process.env.MESA_PUBLIC_BASE_URL,
      webhookSecret: options.webhookSecret ?? process.env.MESA_WEBHOOK_SECRET,
      userAgent: options.userAgent,
    })

    const rawContext = async (org: string) => (await this.engine()).adminContext(org)

    this.raw = {
      whoami: async () => (await this.engine()).whoami((await this.engine()).adminContext(this.defaultOrg)),
      getOrg: async ({ path }) => (await this.engine()).getOrg(await rawContext(path.org), path.org),
      listApiKeys: async ({ path, query }) => (await this.engine()).listApiKeys(await rawContext(path.org), path.org, query),
      createApiKey: async ({ path, body }) => (await this.engine()).createApiKey(await rawContext(path.org), path.org, body),
      revokeApiKey: async ({ path }) => (await this.engine()).revokeApiKey(await rawContext(path.org), path.org, path.id),
      updateApiKey: async ({ path, body }) => (await this.engine()).updateApiKey(await rawContext(path.org), path.org, path.id, body),
      listRepos: async ({ path, query }) => (await this.engine()).listRepos(await rawContext(path.org), path.org, query),
      createRepo: async ({ path, body }) => (await this.engine()).createRepo(await rawContext(path.org), { org: path.org, body }),
      getRepo: async ({ path }) => (await this.engine()).getRepo(await rawContext(path.org), path.org, path.repo),
      updateRepo: async ({ path, body }) => (await this.engine()).updateRepo(await rawContext(path.org), path.org, path.repo, body),
      deleteRepo: async ({ path }) => (await this.engine()).deleteRepo(await rawContext(path.org), path.org, path.repo),
      bulkUpdateRepoTags: async ({ path, body }) => (await this.engine()).bulkUpdateRepoTags(await rawContext(path.org), path.org, body),
      getContent: async ({ path, query }) => (await this.engine()).getContent(await rawContext(path.org), { org: path.org, repo: path.repo, ...(query ?? {}) }),
      listBookmarks: async ({ path, query }) => (await this.engine()).listBookmarks(await rawContext(path.org), path.org, path.repo, query),
      createBookmark: async ({ path, body }) => (await this.engine()).createBookmark(await rawContext(path.org), { org: path.org, repo: path.repo, body }),
      deleteBookmark: async ({ path }) => (await this.engine()).deleteBookmark(await rawContext(path.org), path.org, path.repo, path.bookmark),
      moveBookmark: async ({ path, body }) => (await this.engine()).moveBookmark(await rawContext(path.org), { org: path.org, repo: path.repo, bookmark: path.bookmark, body }),
      mergeBookmark: async ({ path, body }) => (await this.engine()).mergeBookmark(await rawContext(path.org), path.org, path.repo, body),
      listChanges: async ({ path, query }) => (await this.engine()).listChanges(await rawContext(path.org), path.org, path.repo, query),
      createChange: async ({ path, body }) => (await this.engine()).createChange(await rawContext(path.org), { org: path.org, repo: path.repo, body }),
      getChange: async ({ path }) => (await this.engine()).getChange(await rawContext(path.org), path.org, path.repo, path.change_id),
      updateChange: async ({ path, body }) => (await this.engine()).patchChange(await rawContext(path.org), { org: path.org, repo: path.repo, change_id: path.change_id, body }),
      getDiff: async ({ path, query }) => (await this.engine()).getDiff(await rawContext(path.org), path.org, path.repo, query),
      listWebhookTargets: async ({ path, query }) => (await this.engine()).listWebhookTargets(await rawContext(path.org), path.org, query),
      createWebhookTarget: async ({ path, body }) => (await this.engine()).createWebhookTarget(await rawContext(path.org), path.org, body),
      getWebhookTarget: async ({ path }) => (await this.engine()).getWebhookTarget(await rawContext(path.org), path.org, path.webhookTargetId),
      updateWebhookTarget: async ({ path, body }) => (await this.engine()).updateWebhookTarget(await rawContext(path.org), path.org, path.webhookTargetId, body),
      deleteWebhookTarget: async ({ path }) => (await this.engine()).deleteWebhookTarget(await rawContext(path.org), path.org, path.webhookTargetId),
    }

    this.org = {
      get: async (input) => (await this.engine()).getOrg((await this.engine()).adminContext(input?.org ?? this.defaultOrg), input?.org ?? this.defaultOrg),
    }

    this.apiKeys = {
      list: async (input) => this.raw.listApiKeys({ path: { org: await this.resolveOrg(input?.org) }, query: input }),
      create: async (input) => this.raw.createApiKey({ path: { org: await this.resolveOrg(input.org) }, body: input }),
      revoke: async (input) => this.raw.revokeApiKey({ path: { org: await this.resolveOrg(input.org), id: input.id } }),
    }

    this.repos = {
      list: async (input) => this.raw.listRepos({ path: { org: await this.resolveOrg(input?.org) }, query: input }),
      create: async (input) => this.raw.createRepo({ path: { org: await this.resolveOrg(input.org) }, body: input }),
      get: async (input) => this.raw.getRepo({ path: { org: await this.resolveOrg(input.org), repo: input.repo } }),
      update: async (input) => this.raw.updateRepo({ path: { org: await this.resolveOrg(input.org), repo: input.repo }, body: input }),
      delete: async (input) => this.raw.deleteRepo({ path: { org: await this.resolveOrg(input.org), repo: input.repo } }),
    }

    this.content = {
      get: async (input) => this.raw.getContent({ path: { org: await this.resolveOrg(input.org), repo: input.repo }, query: input }),
    }

    this.bookmarks = {
      list: async (input) => this.raw.listBookmarks({ path: { org: await this.resolveOrg(input.org), repo: input.repo }, query: input }),
      create: async (input) => this.raw.createBookmark({ path: { org: await this.resolveOrg(input.org), repo: input.repo }, body: input }),
      delete: async (input) => this.raw.deleteBookmark({ path: { org: await this.resolveOrg(input.org), repo: input.repo, bookmark: input.bookmark } }),
      move: async (input) => this.raw.moveBookmark({ path: { org: await this.resolveOrg(input.org), repo: input.repo, bookmark: input.bookmark }, body: input }),
      merge: async (input) => this.raw.mergeBookmark({ path: { org: await this.resolveOrg(input.org), repo: input.repo }, body: input }),
    }

    this.changes = {
      list: async (input) => this.raw.listChanges({ path: { org: await this.resolveOrg(input.org), repo: input.repo }, query: input }),
      create: async (input) => this.raw.createChange({ path: { org: await this.resolveOrg(input.org), repo: input.repo }, body: input }),
      get: async (input) => this.raw.getChange({ path: { org: await this.resolveOrg(input.org), repo: input.repo, change_id: input.change_id } }),
      patch: async (input) => this.raw.updateChange({ path: { org: await this.resolveOrg(input.org), repo: input.repo, change_id: input.change_id }, body: input }),
    }

    this.diffs = {
      get: async (input) => this.raw.getDiff({ path: { org: await this.resolveOrg(input.org), repo: input.repo }, query: input }),
    }

    this.webhookTargets = {
      list: async (input) => this.raw.listWebhookTargets({ path: { org: await this.resolveOrg(input?.org) }, query: input }),
      create: async (input) => this.raw.createWebhookTarget({ path: { org: await this.resolveOrg(input.org) }, body: input }),
      update: async (input) => this.raw.updateWebhookTarget({ path: { org: await this.resolveOrg(input.org), webhookTargetId: input.webhookTargetId }, body: input }),
      delete: async (input) => this.raw.deleteWebhookTarget({ path: { org: await this.resolveOrg(input.org), webhookTargetId: input.webhookTargetId } }),
    }

    this.webhooks = {
      on: (name, fn) => {
        void this.engine().then((engine) => engine.on(name, fn))
      },
      receive: async (request) => {
        const secret = this.options.webhookSecret ?? process.env.MESA_WEBHOOK_SECRET
        if (!secret) {
          throw new MissingWebhookSecretError()
        }
        await (await this.engine()).receive(request)
      },
    }

    this.fs = {
      mount: async (options) => {
        const org = await this.resolveOrg()
        const engine = await this.engine()
        const admin = engine.adminContext(org)
        const repos = await Promise.all(options.repos.map((repo) => engine.getRepo(admin, org, repo.name)))
        const ephemeral = await engine.createApiKey(admin, org, {
          name: `mesa-fs-${Date.now()}`,
          scopes: [options.mode === "ro" ? "read" : "write"],
          repo_ids: repos.map((repo) => repo.id),
          tags: { ephemeral: "true" },
        })

        const client = this.createEmbeddedClient(org)
        const fsInstance = MesaFileSystem.create({
          org,
          apiKey: ephemeral.key,
          repos: options.repos,
          mode: options.mode,
          cache: options.cache,
          telemetry: options.telemetry,
          __embeddedClient: client,
        } as Parameters<typeof MesaFileSystem.create>[0] & { __embeddedClient: ReturnType<Mesa["createEmbeddedClient"]> })

        const cleanup = () => {
          void engine.revokeApiKey(admin, org, ephemeral.id).catch(noop)
        }

        if (typeof FinalizationRegistry !== "undefined") {
          const registry = new FinalizationRegistry(cleanup)
          registry.register(fsInstance, ephemeral.id)
        }

        process.once("exit", cleanup)
        return fsInstance
      },
    }
  }

  async engine() {
    return this.enginePromise
  }

  async resolveOrg(org?: string) {
    return org ?? this.defaultOrg
  }

  async whoami() {
    return this.raw.whoami()
  }

  async authenticate(org: string, token: string) {
    return (await this.engine()).authenticate(org, token)
  }

  async bootstrapApiKey(value: string) {
    return (await this.engine()).bootstrapApiKey(this.defaultOrg, value)
  }

  async handleRequest(request: Request) {
    return createMesaHttpHandler(this)(request)
  }

  engineWhoami(context: Parameters<Engine["whoami"]>[0]) {
    return this.engine().then((engine) => engine.whoami(context))
  }

  engineGetOrg(context: Parameters<Engine["getOrg"]>[0], org: string) {
    return this.engine().then((engine) => engine.getOrg(context, org))
  }

  engineGetWebhookTarget(context: Parameters<Engine["getOrg"]>[0], org: string, id: string) {
    return this.engine().then((engine) => engine.getWebhookTarget(context, org, id))
  }

  engineGetUnifiedDiff(context: Parameters<Engine["getOrg"]>[0], org: string, repo: string, query: GetDiffQuery) {
    return this.engine().then((engine) => engine.getUnifiedDiff(context, org, repo, query))
  }

  private createEmbeddedClient(org: string) {
    return {
      org,
      getRepo: async (repo: string) => this.repos.get({ org, repo }),
      listBookmarks: async (repo: string) => this.bookmarks.list({ org, repo }),
      createBookmark: async (repo: string, name: string, changeId: string) => {
        await this.bookmarks.create({ org, repo, name, change_id: changeId })
      },
      moveBookmark: async (repo: string, name: string, changeId: string) => {
        await this.bookmarks.move({ org, repo, bookmark: name, change_id: changeId })
      },
      listChanges: async (repo: string, bookmark?: string) => this.changes.list({ org, repo, bookmark }),
      createChange: async (repo: string, body: CreateChangeBody) => {
        const change = await this.changes.create({ org, repo, ...body })
        return { changeOid: change.id }
      },
      getChange: async (repo: string, changeId: string) => this.changes.get({ org, repo, change_id: changeId }),
      patchChange: async (repo: string, changeId: string, body: { files?: CreateChangeBody["files"]; resolutions?: Resolution[] }) => {
        const change = await this.changes.patch({ org, repo, change_id: changeId, ...body })
        return { changeOid: change.id }
      },
      getContent: async (repo: string, input: { change_id?: string; path?: string; depth?: number }) =>
        this.content.get({ org, repo, ...input }),
    }
  }
}

export { SIGNATURE_HEADER, sign }
