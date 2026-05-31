import { Schema } from "effect"

export const MesaScope = Schema.Literal("read", "write", "admin")
export type MesaScope = typeof MesaScope.Type

export const MesaPerson = Schema.Struct({
  name: Schema.String,
  email: Schema.String,
  date: Schema.optional(Schema.String),
})
export type MesaPerson = typeof MesaPerson.Type

export const MesaRepo = Schema.Struct({
  id: Schema.String,
  org: Schema.String,
  name: Schema.String,
  default_bookmark: Schema.String,
  head_change_id: Schema.String,
  created_at: Schema.String,
  tags: Schema.Record({ key: Schema.String, value: Schema.String }),
})
export type MesaRepo = typeof MesaRepo.Type

export const MesaBookmark = Schema.Struct({
  name: Schema.String,
  change_id: Schema.String,
  is_default: Schema.Boolean,
})
export type MesaBookmark = typeof MesaBookmark.Type

export const MesaChange = Schema.Struct({
  id: Schema.String,
  current_commit_oid: Schema.String,
  is_conflicted: Schema.Boolean,
  message: Schema.String,
  author: MesaPerson,
  committer: MesaPerson,
  parents: Schema.Array(Schema.String),
  created_at: Schema.String,
  updated_at: Schema.String,
})
export type MesaChange = typeof MesaChange.Type

export const MesaApiKey = Schema.Struct({
  id: Schema.String,
  name: Schema.NullOr(Schema.String),
  scopes: Schema.Array(Schema.String),
  repo_ids: Schema.NullOr(Schema.Array(Schema.String)),
  metadata: Schema.NullOr(Schema.Unknown),
  tags: Schema.Record({ key: Schema.String, value: Schema.String }),
  last_used_at: Schema.NullOr(Schema.String),
  expires_at: Schema.NullOr(Schema.String),
  revoked_at: Schema.NullOr(Schema.String),
  created_at: Schema.String,
})
export type MesaApiKey = typeof MesaApiKey.Type

export const MesaWebhookTarget = Schema.Struct({
  id: Schema.String,
  name: Schema.NullOr(Schema.String),
  url: Schema.String,
  events: Schema.Array(Schema.String),
  repo_ids: Schema.NullOr(Schema.Array(Schema.String)),
  created_at: Schema.String,
  updated_at: Schema.String,
})
export type MesaWebhookTarget = typeof MesaWebhookTarget.Type

export const MesaWhoAmI = Schema.Struct({
  org: Schema.Struct({
    id: Schema.String,
    slug: Schema.String,
    name: Schema.String,
  }),
  key_id: Schema.NullOr(Schema.String),
  key_name: Schema.NullOr(Schema.String),
  scopes: Schema.Array(Schema.String),
})
export type MesaWhoAmI = typeof MesaWhoAmI.Type

export const MesaOrg = Schema.Struct({
  created_at: Schema.String,
  num_repos: Schema.Number,
})
export type MesaOrg = typeof MesaOrg.Type

export const MesaListRepos = Schema.Struct({
  next_cursor: Schema.NullOr(Schema.String),
  has_more: Schema.Boolean,
  repos: Schema.Array(MesaRepo),
})
export type MesaListRepos = typeof MesaListRepos.Type

export const MesaListBookmarks = Schema.Struct({
  next_cursor: Schema.NullOr(Schema.String),
  has_more: Schema.Boolean,
  bookmarks: Schema.Array(MesaBookmark),
})
export type MesaListBookmarks = typeof MesaListBookmarks.Type

export const MesaListChanges = Schema.Struct({
  next_cursor: Schema.NullOr(Schema.String),
  has_more: Schema.Boolean,
  changes: Schema.Array(MesaChange),
})
export type MesaListChanges = typeof MesaListChanges.Type

export const MesaListApiKeys = Schema.Struct({
  next_cursor: Schema.NullOr(Schema.String),
  has_more: Schema.Boolean,
  api_keys: Schema.Array(MesaApiKey),
})
export type MesaListApiKeys = typeof MesaListApiKeys.Type

export const MesaListWebhookTargets = Schema.Struct({
  next_cursor: Schema.NullOr(Schema.String),
  has_more: Schema.Boolean,
  webhook_targets: Schema.Array(MesaWebhookTarget),
})
export type MesaListWebhookTargets = typeof MesaListWebhookTargets.Type

const MesaTags = Schema.Record({ key: Schema.String, value: Schema.String })
const MesaNullableTags = Schema.Record({ key: Schema.String, value: Schema.NullOr(Schema.String) })

export const MesaCreateApiKeyBody = Schema.Struct({
  name: Schema.optional(Schema.String),
  scopes: Schema.optional(Schema.Array(MesaScope)),
  repo_ids: Schema.optional(Schema.Array(Schema.String)),
  expires_in_seconds: Schema.optional(Schema.Number),
  tags: Schema.optional(MesaTags),
})
export type MesaCreateApiKeyBody = typeof MesaCreateApiKeyBody.Type

export const MesaCreateApiKey = Schema.Struct({
  id: Schema.String,
  key: Schema.String,
  name: Schema.NullOr(Schema.String),
  scopes: Schema.Array(Schema.String),
  repo_ids: Schema.NullOr(Schema.Array(Schema.String)),
  tags: MesaTags,
  created_at: Schema.String,
})
export type MesaCreateApiKey = typeof MesaCreateApiKey.Type

export const MesaUpdateApiKeyBody = Schema.Struct({
  tags: MesaNullableTags,
})
export type MesaUpdateApiKeyBody = typeof MesaUpdateApiKeyBody.Type

export const MesaUpdateApiKey = Schema.Struct({
  tags: MesaTags,
})
export type MesaUpdateApiKey = typeof MesaUpdateApiKey.Type

export const MesaSuccess = Schema.Struct({ success: Schema.Literal(true) })
export type MesaSuccess = typeof MesaSuccess.Type

export const MesaCreateRepoBody = Schema.Struct({
  name: Schema.optional(Schema.String),
  default_bookmark: Schema.optional(Schema.String),
  tags: Schema.optional(MesaTags),
})
export type MesaCreateRepoBody = typeof MesaCreateRepoBody.Type

export const MesaUpdateRepoBody = Schema.Struct({
  name: Schema.optional(Schema.String),
  default_bookmark: Schema.optional(Schema.String),
  tags: Schema.optional(MesaNullableTags),
})
export type MesaUpdateRepoBody = typeof MesaUpdateRepoBody.Type

export const MesaBulkUpdateRepoTagsBody = Schema.Struct({
  repo_ids: Schema.Array(Schema.String),
  action: Schema.Literal("set", "remove"),
  key: Schema.String,
  value: Schema.optional(Schema.String),
})
export type MesaBulkUpdateRepoTagsBody = typeof MesaBulkUpdateRepoTagsBody.Type

export const MesaBulkUpdateRepoTags = Schema.Struct({
  updated: Schema.Number,
})
export type MesaBulkUpdateRepoTags = typeof MesaBulkUpdateRepoTags.Type

export const MesaCreateBookmarkBody = Schema.Struct({
  name: Schema.String,
  change_id: Schema.String,
})
export type MesaCreateBookmarkBody = typeof MesaCreateBookmarkBody.Type

export const MesaMoveBookmarkBody = Schema.Struct({
  change_id: Schema.String,
})
export type MesaMoveBookmarkBody = typeof MesaMoveBookmarkBody.Type

export const MesaResolution = Schema.Union(
  Schema.Struct({
    path: Schema.String,
    content: Schema.optional(Schema.String),
    take: Schema.optional(Schema.Literal("target", "source")),
    encoding: Schema.optional(Schema.Literal("base64")),
  }),
  Schema.Struct({
    path: Schema.String,
    hunks: Schema.Array(
      Schema.Struct({
        hunk_id: Schema.String,
        content: Schema.optional(Schema.String),
        take: Schema.optional(Schema.Literal("target", "source")),
        encoding: Schema.optional(Schema.Literal("base64")),
      }),
    ),
  }),
)
export type MesaResolution = typeof MesaResolution.Type

export const MesaMergeBookmarkBody = Schema.Struct({
  target: Schema.String,
  source: Schema.String,
  delete_source: Schema.optional(Schema.Boolean),
  allow_conflicted: Schema.optional(Schema.Boolean),
  resolutions: Schema.optional(Schema.Array(MesaResolution)),
})
export type MesaMergeBookmarkBody = typeof MesaMergeBookmarkBody.Type

export const MesaFileOperation = Schema.Union(
  Schema.Struct({
    path: Schema.String,
    content: Schema.String,
    encoding: Schema.optional(Schema.Literal("base64")),
    action: Schema.optional(Schema.Literal("upsert")),
    mode: Schema.optional(Schema.Literal("100644", "100755", "120000")),
  }),
  Schema.Struct({
    path: Schema.String,
    action: Schema.Literal("delete"),
  }),
)
export type MesaFileOperation = typeof MesaFileOperation.Type

export const MesaCreateChangeBody = Schema.Struct({
  message: Schema.optional(Schema.String),
  author: Schema.optional(MesaPerson),
  committer: Schema.optional(MesaPerson),
  files: Schema.optional(Schema.Array(MesaFileOperation)),
  base_change_id: Schema.String,
})
export type MesaCreateChangeBody = typeof MesaCreateChangeBody.Type

export const MesaUpdateChangeBody = Schema.Struct({
  message: Schema.optional(Schema.String),
  author: Schema.optional(MesaPerson),
  committer: Schema.optional(MesaPerson),
  files: Schema.optional(Schema.Array(MesaFileOperation)),
  base_commit_oid: Schema.optional(Schema.String),
  resolutions: Schema.optional(Schema.Array(MesaResolution)),
})
export type MesaUpdateChangeBody = typeof MesaUpdateChangeBody.Type

export const MesaCreateWebhookTargetBody = Schema.Struct({
  name: Schema.optional(Schema.String),
  url: Schema.String,
  events: Schema.optional(Schema.Array(Schema.String)),
  repo_ids: Schema.optional(Schema.Array(Schema.String)),
})
export type MesaCreateWebhookTargetBody = typeof MesaCreateWebhookTargetBody.Type

export const MesaUpdateWebhookTargetBody = Schema.Struct({
  name: Schema.optional(Schema.NullOr(Schema.String)),
  url: Schema.optional(Schema.String),
  events: Schema.optional(Schema.Array(Schema.String)),
  repo_ids: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))),
})
export type MesaUpdateWebhookTargetBody = typeof MesaUpdateWebhookTargetBody.Type

export const MesaCreateWebhookTarget = Schema.extend(
  MesaWebhookTarget,
  Schema.Struct({ secret: Schema.String }),
)
export type MesaCreateWebhookTarget = typeof MesaCreateWebhookTarget.Type

export const MesaGetDiffQuery = Schema.Struct({
  base_change_id: Schema.String,
  head_change_id: Schema.String,
  conflicts: Schema.optional(Schema.Literal("include", "only", "exclude")),
})
export type MesaGetDiffQuery = typeof MesaGetDiffQuery.Type

export const MesaApiError = Schema.Struct({
  error: Schema.Struct({
    code: Schema.String,
    message: Schema.String,
    details: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.Unknown })),
  }),
})
export type MesaApiError = typeof MesaApiError.Type

export const MESA_API = {
  whoami: { path: "/whoami", method: "GET" as const },
  org: { path: "/:org", method: "GET" as const },
  apiKeys: {
    list: { path: "/:org/api-keys", method: "GET" as const },
    create: { path: "/:org/api-keys", method: "POST" as const },
    revoke: { path: "/:org/api-keys/:id", method: "POST" as const },
    update: { path: "/:org/api-keys/:id", method: "PATCH" as const },
  },
  webhookTargets: {
    list: { path: "/:org/webhook-targets", method: "GET" as const },
    create: { path: "/:org/webhook-targets", method: "POST" as const },
    get: { path: "/:org/webhook-targets/:webhookTargetId", method: "GET" as const },
    update: { path: "/:org/webhook-targets/:webhookTargetId", method: "PATCH" as const },
    delete: { path: "/:org/webhook-targets/:webhookTargetId", method: "DELETE" as const },
  },
  repos: {
    list: { path: "/:org/repos", method: "GET" as const },
    create: { path: "/:org/repos", method: "POST" as const },
    bulkTags: { path: "/:org/repos/tags", method: "POST" as const },
    get: { path: "/:org/:repo", method: "GET" as const },
    update: { path: "/:org/:repo", method: "PATCH" as const },
    delete: { path: "/:org/:repo", method: "DELETE" as const },
  },
  content: {
    get: { path: "/:org/:repo/content", method: "GET" as const },
  },
  bookmarks: {
    list: { path: "/:org/:repo/bookmarks", method: "GET" as const },
    create: { path: "/:org/:repo/bookmarks", method: "POST" as const },
    delete: { path: "/:org/:repo/bookmarks/:bookmark", method: "DELETE" as const },
    move: { path: "/:org/:repo/bookmarks/:bookmark", method: "PATCH" as const },
    merge: { path: "/:org/:repo/bookmarks/merge", method: "POST" as const },
  },
  changes: {
    list: { path: "/:org/:repo/changes", method: "GET" as const },
    create: { path: "/:org/:repo/changes", method: "POST" as const },
    get: { path: "/:org/:repo/changes/:change_id", method: "GET" as const },
    patch: { path: "/:org/:repo/changes/:change_id", method: "PATCH" as const },
  },
  diff: {
    get: { path: "/:org/:repo/diff", method: "GET" as const },
  },
} as const
