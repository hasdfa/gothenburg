import type { BashLogger, BashOptions } from "just-bash"

export const ROOT_CHANGE_ID = "z".repeat(32)
export const ROOT_COMMIT_OID = "0".repeat(64)

export type StringMap = Record<string, string>
export type NullableStringMap = Record<string, string | null>
export type Scope = "read" | "write" | "admin"

export type Person = {
  name: string
  email: string
  date?: string
}

export type Organization = {
  id: string
  slug: string
  name: string
}

export type RepositoryIdentity = {
  id: string
  name: string
  url: string
}

export type StorageOptions = {
  provider: "s3"
  bucket: string
  region?: string
  endpoint?: string
  accessKeyId?: string
  secretAccessKey?: string
  sessionToken?: string
  forcePathStyle?: boolean
  prefix?: string
}

export type DatabaseOptions =
  | {
      provider: "sqlite"
      url?: string
    }
  | {
      provider: "postgres"
      url: string
    }
  | {
      provider: "mysql"
      url: string
    }

export type MesaOptions = {
  org?: string
  storage?: StorageOptions
  database?: DatabaseOptions
  webhookSecret?: string
  publicBaseUrl?: string
  fetch?: typeof globalThis.fetch
  userAgent?: string
}

export type PaginationQuery = {
  cursor?: string
  limit?: number
}

export type WhoamiResponse = {
  org: Organization
  key_id: string | null
  key_name: string | null
  scopes: string[]
}

export type GetOrgResponse = {
  created_at: string
  num_repos: number
}

export type ApiKeySummary = {
  id: string
  name: string | null
  scopes: string[]
  repo_ids: string[] | null
  metadata: Record<string, unknown> | null
  tags: StringMap
  last_used_at: string | null
  expires_at: string | null
  revoked_at: string | null
  created_at: string
}

export type ListApiKeysQuery = PaginationQuery & {
  query?: string
  status?: "active" | "revoked" | "expired" | "all"
  scope?: Scope
  repo_id?: string
}

export type ListApiKeysResponse = {
  next_cursor: string | null
  has_more: boolean
  api_keys: ApiKeySummary[]
}

export type CreateApiKeyBody = {
  name?: string
  scopes?: Scope[]
  repo_ids?: string[]
  expires_in_seconds?: number
  tags?: StringMap
}

export type CreateApiKeyResponse = {
  id: string
  key: string
  name: string | null
  scopes: string[]
  repo_ids: string[] | null
  tags: StringMap
  created_at: string
}

export type UpdateApiKeyBody = {
  tags: NullableStringMap
}

export type UpdateApiKeyResponse = {
  tags: StringMap
}

export type RevokeApiKeyResponse = {
  success: true
}

export type Repo = {
  id: string
  org: string
  name: string
  default_bookmark: string
  head_change_id: string
  created_at: string
  tags: StringMap
}

export type ListReposQuery = PaginationQuery & {
  tags?: string
}

export type ListReposResponse = {
  next_cursor: string | null
  has_more: boolean
  repos: Repo[]
}

export type CreateRepoBody = {
  name?: string
  default_bookmark?: string
  tags?: StringMap
}

export type UpdateRepoBody = {
  name?: string
  default_bookmark?: string
  tags?: NullableStringMap
}

export type BulkUpdateRepoTagsBody = {
  repo_ids: string[]
  action: "set" | "remove"
  key: string
  value?: string
}

export type BulkUpdateRepoTagsResponse = {
  updated: number
}

export type DirectoryEntry =
  | {
      type: "file"
      name: string
      path: string
      sha: string
      size: number
      mode: "100644" | "100755"
    }
  | {
      type: "symlink"
      name: string
      path: string
      sha: string
      size: number
      mode: "120000"
    }
  | {
      type: "dir"
      name: string
      path: string
      sha: string
    }

export type GetContentResponse =
  | {
      type: "file"
      name: string
      path: string
      sha: string
      is_conflicted?: boolean
      size: number
      encoding: "base64"
      content: string
      mode: "100644" | "100755"
    }
  | {
      type: "symlink"
      name: string
      path: string
      sha: string
      is_conflicted?: boolean
      size: number
      encoding: "base64"
      content: string
      mode: "120000"
    }
  | {
      type: "dir"
      name: string
      path: string
      sha: string
      child_count: number
      entries: DirectoryEntry[]
    }

export type Bookmark = {
  name: string
  change_id: string
  is_default: boolean
}

export type ListBookmarksResponse = {
  next_cursor: string | null
  has_more: boolean
  bookmarks: Bookmark[]
}

export type ListBookmarksQuery = PaginationQuery

export type CreateBookmarkBody = {
  name: string
  change_id: string
}

export type CreateBookmarkResponse = Bookmark

export type DeleteBookmarkResponse = {
  success: true
}

export type MoveBookmarkBody = {
  change_id: string
}

export type MoveBookmarkResponse = Bookmark & {
  from_change_id: string | null
}

export type Resolution =
  | {
      path: string
      content?: string
      take?: "target" | "source"
      encoding?: "base64"
    }
  | {
      path: string
      hunks: Array<{
        hunk_id: string
        content?: string
        take?: "target" | "source"
        encoding?: "base64"
      }>
    }

export type MergeBookmarkBody = {
  target: string
  source: string
  delete_source?: boolean
  allow_conflicted?: boolean
  resolutions?: Resolution[]
}

export type MergeBookmarkResponse = {
  name: string
  change_id: string
  is_default: boolean
}

export type ChangeSummary = {
  id: string
  current_commit_oid: string
  is_conflicted: boolean
  message: string
  author: Person
  committer: Person
  parents: string[]
  created_at: string
  updated_at: string
}

export type ListChangesQuery = PaginationQuery & {
  bookmark?: string
}

export type ListChangesResponse = {
  next_cursor: string | null
  has_more: boolean
  changes: ChangeSummary[]
}

export type FileOperation =
  | {
      path: string
      content: string
      encoding?: "base64"
      action?: "upsert"
      mode?: "100644" | "100755" | "120000"
    }
  | {
      path: string
      action: "delete"
    }

export type CreateChangeBody = {
  message?: string
  author?: Person
  committer?: Person
  files?: FileOperation[]
  base_change_id: string
}

export type GetChangeResponse = ChangeSummary & {
  files: string[]
  conflicts: string[]
}

export type UpdateChangeBody = {
  message?: string
  author?: Person
  committer?: Person
  files?: FileOperation[]
  base_commit_oid?: string
  resolutions?: Resolution[]
}

export type DiffHunk = {
  old_start: number
  old_lines: number
  new_start: number
  new_lines: number
  lines: Array<{
    kind: "context" | "added" | "deleted" | "annotation"
    text: string
  }>
}

export type ConflictHunk = {
  hunk_id: string
  old_start: number
  old_lines: number
  new_start: number
  new_lines: number
  target: {
    content: string
  } | null
  base: {
    content: string
  } | null
  source: {
    content: string
  } | null
}

export type DiffEntry = {
  path: string
  status: "added" | "modified" | "deleted" | "renamed"
  old_path: string | null
  size_bytes?: number
  is_conflicted: boolean
  omitted_reason: "binary" | "too_large" | "file_limit" | null
  hunks: DiffHunk[] | null
  conflict_hunks: ConflictHunk[] | null
}

export type ConflictedDiffEntry = {
  path: string
  hunks: ConflictHunk[]
  size_bytes?: number
  omitted_reason?: "binary" | "too_large" | null
}

export type GetDiffQuery = {
  base_change_id: string
  head_change_id: string
  conflicts?: "include" | "only" | "exclude"
}

export type GetDiffResponse = {
  base_change_id: string
  head_change_id: string
  stats: {
    entries: number
    additions: number
    deletions: number
    changes: number
    conflicted_entries: number
    conflicted_hunks: number
  }
  truncated: boolean
  entries: DiffEntry[]
  conflicted_entries: ConflictedDiffEntry[]
}

export const webhookEventNames = [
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
] as const

export type WebhookEventName = (typeof webhookEventNames)[number]

export type WebhookTarget = {
  id: string
  name: string | null
  url: string
  events: WebhookEventName[]
  repo_ids: string[] | null
  created_at: string
  updated_at: string
}

export type ListWebhookTargetsResponse = {
  next_cursor: string | null
  has_more: boolean
  webhook_targets: WebhookTarget[]
}

export type ListWebhookTargetsQuery = PaginationQuery

export type CreateWebhookTargetBody = {
  name?: string
  url: string
  events?: WebhookEventName[]
  repo_ids?: string[]
}

export type CreateWebhookTargetResponse = WebhookTarget & {
  secret: string
}

export type UpdateWebhookTargetBody = {
  name?: string | null
  url?: string
  events?: WebhookEventName[]
  repo_ids?: string[] | null
}

export type DeleteWebhookTargetResponse = {
  success: true
}

export type RepoCreatedPayload = {
  repo: Repo
}

export type RepoUpdatedPayload = {
  repo: Repo
  before: {
    name: string
    default_bookmark: string
    tags: StringMap
  }
  after: {
    name: string
    default_bookmark: string
    tags: StringMap
  }
}

export type RepoDeletedPayload = {
  repo: Repo
}

export type BookmarkPayload = {
  name: string
  is_default: boolean
  change_id: string
  commit_oid: string
}

export type BookmarkCreatedPayload = {
  bookmark: BookmarkPayload
}

export type BookmarkDeletedPayload = {
  bookmark: BookmarkPayload
}

export type BookmarkMovedPayload = {
  bookmark: BookmarkPayload
  from: {
    change_id: string
    commit_oid: string
  }
}

export type BookmarkMergedPayload = {
  bookmark: BookmarkPayload
}

export type ChangeCreatedPayload = {
  change: ChangeSummary
}

export type ChangeEvolvedPayload = {
  change: ChangeSummary
  previous_current_commit_oid: string
}

export type PushPayload = {
  updates: Array<{
    ref: string
    bookmark: string
    before: string | null
    after: string | null
    action: "created" | "updated" | "deleted"
  }>
  reconciliation: {
    reconciled_commit_count: number
    touched_change_count: number
    changes_created_count: number
    evolog_inserted_count: number
    invalid_change_id_header_count: number
    dirty_change_skip_count: number
  }
}

type WebhookPayloadMap = {
  "repo.created": RepoCreatedPayload
  "repo.updated": RepoUpdatedPayload
  "repo.deleted": RepoDeletedPayload
  "bookmark.created": BookmarkCreatedPayload
  "bookmark.deleted": BookmarkDeletedPayload
  "bookmark.moved": BookmarkMovedPayload
  "bookmark.merged": BookmarkMergedPayload
  "change.created": ChangeCreatedPayload
  "change.evolved": ChangeEvolvedPayload
  push: PushPayload
}

export type WebhookEventOf<T extends WebhookEventName> = {
  id: string
  occurred_at: string
  organization: Organization
  repository: RepositoryIdentity | null
  type: T
  data: WebhookPayloadMap[T]
}

export type WebhookEvent = {
  [K in WebhookEventName]: WebhookEventOf<K>
}[WebhookEventName]

export type WebhookHandler<T extends WebhookEventName = WebhookEventName> = (event: WebhookEventOf<T>) => Promise<void> | void

export type ChangeResult = {
  changeOid: string
}

export type ChangeRevArgs = {
  repo: string
} & (
  | {
      bookmark: string
      changeId?: never
    }
  | {
      bookmark?: never
      changeId: string
    }
)

export type ChangeListArgs = {
  repo: string
  limit?: number
}

export type ChangeInfo = {
  changeId: string
  commitOid: string
}

export type BookmarkCreateArgs = {
  repo: string
  name: string
}

export type BookmarkMoveArgs = {
  repo: string
  name: string
  changeId: string
}

export type BookmarkListArgs = {
  repo: string
}

export type ChangeOps = {
  new: (args: ChangeRevArgs) => Promise<ChangeResult>
  edit: (args: ChangeRevArgs) => Promise<ChangeResult>
  list: (args: ChangeListArgs) => Promise<ChangeInfo[]>
}

export type BookmarkOps = {
  create: (args: BookmarkCreateArgs) => Promise<void>
  move: (args: BookmarkMoveArgs) => Promise<void>
  list: (args: BookmarkListArgs) => Promise<string[]>
}

export type LogRecord = {
  level: string
  target: string
  message: string
  timestamp: number
  fields: Record<string, unknown>
}

export type TelemetryConfig = {
  logLevel?: "error" | "warn" | "info" | "debug"
  onLog?: (record: LogRecord) => void
}

export type MesaBashOptions = Pick<
  BashOptions,
  "env" | "cwd" | "executionLimits" | "fetch" | "network" | "python" | "javascript" | "commands" | "customCommands" | "logger"
>

export type FromRevision =
  | {
      bookmark?: string
      changeId?: never
    }
  | {
      bookmark?: never
      changeId?: string
    }

export type RepoConfig = {
  name: string
} & FromRevision

export type MesaFileSystemConfig = {
  org: string
  apiKey: string
  repos: RepoConfig[]
  mountedRepos?: string[] | "all"
  cache?: {
    diskCache?: {
      path: string
      maxSizeBytes?: number
    }
  }
  apiBaseUrl?: string
  vcsUrl?: string
  telemetry?: TelemetryConfig
  mode?: "ro" | "rw"
}

export type FsMountOptions = {
  repos: RepoConfig[]
  mode?: "rw" | "ro"
  cache?: {
    diskCache?: {
      path: string
      maxSizeBytes?: number
    }
  }
  telemetry?: TelemetryConfig
}

export type ApiErrorResponse = {
  error: {
    code: string
    message: string
    details?: Record<string, unknown>
  }
}

export type MountLifecycleHandle = {
  registerEphemeralKeyCleanup: (keyId: string) => void
}
