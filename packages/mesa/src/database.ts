import BetterSqlite3 from "better-sqlite3"
import mysql from "mysql2/promise"
import { Pool } from "pg"
import type {
  ApiKeySummary,
  DatabaseOptions,
  Person,
  Repo,
  StringMap,
  WebhookEventName,
  WebhookTarget,
} from "./types.js"
import { nowIso, resolveSqliteFile } from "./utils.js"

type SqlValue = string | number | null

type Queryable =
  | BetterSqlite3.Database
  | Pool
  | mysql.Pool

type SnapshotRecord = {
  id: string
  org_slug: string
  repo_id: string
  manifest_key: string
  file_count: number
  created_at: string
}

type BookmarkRecord = {
  name: string
  change_id: string
  is_default: boolean
}

export type ChangeRecord = {
  id: string
  org_slug: string
  repo_id: string
  message: string
  author: Person
  committer: Person
  parents: string[]
  created_at: string
  updated_at: string
  current_commit_oid: string
  snapshot_id: string
  is_conflicted: boolean
  conflicts: ConflictRecord[]
}

export type ConflictRecord = {
  path: string
  hunks: Array<{
    hunk_id: string
    old_start: number
    old_lines: number
    new_start: number
    new_lines: number
    target: { content: string } | null
    base: { content: string } | null
    source: { content: string } | null
  }>
  size_bytes?: number
  omitted_reason?: "binary" | "too_large" | null
}

type ApiKeyRecord = ApiKeySummary & {
  org_slug: string
  key_hash: string
}

type RepoRecord = Repo

type WebhookTargetRecord = WebhookTarget & {
  org_slug: string
  secret: string
}

type DeliveryRecord = {
  id: string
  org_slug: string
  target_id: string
  event_id: string
  event_type: string
  response_status: number | null
  response_body: string | null
  error_message: string | null
  created_at: string
}

const parseJson = <T>(value: unknown, fallback: T): T => {
  if (value === null || value === undefined || value === "") {
    return fallback
  }

  if (typeof value !== "string") {
    return value as T
  }

  return JSON.parse(value) as T
}

const serializeJson = (value: unknown) => JSON.stringify(value)

const toBoolean = (value: unknown) => value === true || value === 1 || value === "1"

const toPgSql = (sql: string) => {
  let index = 0
  return sql.replace(/\?/g, () => `$${++index}`)
}

class DbAdapter {
  readonly provider: DatabaseOptions["provider"]
  private readonly db: Queryable

  private constructor(provider: DatabaseOptions["provider"], db: Queryable) {
    this.provider = provider
    this.db = db
  }

  static async create(options: DatabaseOptions): Promise<DbAdapter> {
    if (options.provider === "sqlite") {
      const sqlite = new BetterSqlite3(resolveSqliteFile(options.url))
      return new DbAdapter("sqlite", sqlite)
    }

    if (options.provider === "postgres") {
      return new DbAdapter(
        "postgres",
        new Pool({
          connectionString: options.url,
        }),
      )
    }

    return new DbAdapter(
      "mysql",
      mysql.createPool({
        uri: options.url,
      }),
    )
  }

  async close() {
    if (this.provider === "sqlite") {
      ;(this.db as BetterSqlite3.Database).close()
      return
    }

    if (this.provider === "postgres") {
      await (this.db as Pool).end()
      return
    }

    await (this.db as mysql.Pool).end()
  }

  async exec(sql: string, params: SqlValue[] = []) {
    if (this.provider === "sqlite") {
      ;(this.db as BetterSqlite3.Database).prepare(sql).run(...params)
      return
    }

    if (this.provider === "postgres") {
      await (this.db as Pool).query(toPgSql(sql), params)
      return
    }

    await (this.db as mysql.Pool).execute(sql, params)
  }

  async get<T>(sql: string, params: SqlValue[] = []) {
    if (this.provider === "sqlite") {
      return ((this.db as BetterSqlite3.Database).prepare(sql).get(...params) as T | undefined) ?? null
    }

    if (this.provider === "postgres") {
      const result = await (this.db as Pool).query(toPgSql(sql), params)
      return ((result.rows[0] as T | undefined) ?? null) as T | null
    }

    const [rows] = await (this.db as mysql.Pool).execute(sql, params)
    return ((rows as T[])[0] ?? null) as T | null
  }

  async all<T>(sql: string, params: SqlValue[] = []) {
    if (this.provider === "sqlite") {
      return (this.db as BetterSqlite3.Database).prepare(sql).all(...params) as T[]
    }

    if (this.provider === "postgres") {
      const result = await (this.db as Pool).query(toPgSql(sql), params)
      return result.rows as unknown as T[]
    }

    const [rows] = await (this.db as mysql.Pool).execute(sql, params)
    return rows as T[]
  }
}

const migrations = [
  `
    CREATE TABLE IF NOT EXISTS mesa_orgs (
      slug TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS mesa_api_keys (
      id TEXT PRIMARY KEY,
      org_slug TEXT NOT NULL,
      name TEXT,
      key_hash TEXT NOT NULL,
      scopes_json TEXT NOT NULL,
      repo_ids_json TEXT,
      metadata_json TEXT,
      tags_json TEXT NOT NULL,
      last_used_at TEXT,
      expires_at TEXT,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS mesa_repos (
      id TEXT PRIMARY KEY,
      org_slug TEXT NOT NULL,
      name TEXT NOT NULL,
      default_bookmark TEXT NOT NULL,
      head_change_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      tags_json TEXT NOT NULL
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS mesa_bookmarks (
      id TEXT PRIMARY KEY,
      org_slug TEXT NOT NULL,
      repo_id TEXT NOT NULL,
      name TEXT NOT NULL,
      change_id TEXT NOT NULL,
      is_default INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS mesa_changes (
      id TEXT PRIMARY KEY,
      org_slug TEXT NOT NULL,
      repo_id TEXT NOT NULL,
      message TEXT NOT NULL,
      author_json TEXT NOT NULL,
      committer_json TEXT NOT NULL,
      parents_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      current_commit_oid TEXT NOT NULL,
      snapshot_id TEXT NOT NULL,
      is_conflicted INTEGER NOT NULL,
      conflicts_json TEXT NOT NULL
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS mesa_snapshots (
      id TEXT PRIMARY KEY,
      org_slug TEXT NOT NULL,
      repo_id TEXT NOT NULL,
      manifest_key TEXT NOT NULL,
      file_count INTEGER NOT NULL,
      created_at TEXT NOT NULL
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS mesa_webhook_targets (
      id TEXT PRIMARY KEY,
      org_slug TEXT NOT NULL,
      name TEXT,
      url TEXT NOT NULL,
      events_json TEXT NOT NULL,
      repo_ids_json TEXT,
      secret TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS mesa_webhook_deliveries (
      id TEXT PRIMARY KEY,
      org_slug TEXT NOT NULL,
      target_id TEXT NOT NULL,
      event_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      response_status INTEGER,
      response_body TEXT,
      error_message TEXT,
      created_at TEXT NOT NULL
    )
  `,
]

const mapApiKey = (row: Record<string, unknown>): ApiKeyRecord => ({
  id: String(row.id),
  org_slug: String(row.org_slug),
  name: row.name ? String(row.name) : null,
  key_hash: String(row.key_hash),
  scopes: parseJson<string[]>(row.scopes_json, []),
  repo_ids: parseJson<string[] | null>(row.repo_ids_json, null),
  metadata: parseJson<Record<string, unknown> | null>(row.metadata_json, null),
  tags: parseJson<StringMap>(row.tags_json, {}),
  last_used_at: row.last_used_at ? String(row.last_used_at) : null,
  expires_at: row.expires_at ? String(row.expires_at) : null,
  revoked_at: row.revoked_at ? String(row.revoked_at) : null,
  created_at: String(row.created_at),
})

const mapRepo = (row: Record<string, unknown>): RepoRecord => ({
  id: String(row.id),
  org: String(row.org_slug),
  name: String(row.name),
  default_bookmark: String(row.default_bookmark),
  head_change_id: String(row.head_change_id),
  created_at: String(row.created_at),
  tags: parseJson<StringMap>(row.tags_json, {}),
})

const mapBookmark = (row: Record<string, unknown>): BookmarkRecord => ({
  name: String(row.name),
  change_id: String(row.change_id),
  is_default: toBoolean(row.is_default),
})

const mapChange = (row: Record<string, unknown>): ChangeRecord => ({
  id: String(row.id),
  org_slug: String(row.org_slug),
  repo_id: String(row.repo_id),
  message: String(row.message),
  author: parseJson<Person>(row.author_json, { name: "", email: "" }),
  committer: parseJson<Person>(row.committer_json, { name: "", email: "" }),
  parents: parseJson<string[]>(row.parents_json, []),
  created_at: String(row.created_at),
  updated_at: String(row.updated_at),
  current_commit_oid: String(row.current_commit_oid),
  snapshot_id: String(row.snapshot_id),
  is_conflicted: toBoolean(row.is_conflicted),
  conflicts: parseJson<ConflictRecord[]>(row.conflicts_json, []),
})

const mapSnapshot = (row: Record<string, unknown>): SnapshotRecord => ({
  id: String(row.id),
  org_slug: String(row.org_slug),
  repo_id: String(row.repo_id),
  manifest_key: String(row.manifest_key),
  file_count: Number(row.file_count),
  created_at: String(row.created_at),
})

const mapWebhookTarget = (row: Record<string, unknown>): WebhookTargetRecord => ({
  id: String(row.id),
  org_slug: String(row.org_slug),
  name: row.name ? String(row.name) : null,
  url: String(row.url),
  events: parseJson<WebhookEventName[]>(row.events_json, []),
  repo_ids: parseJson<string[] | null>(row.repo_ids_json, null),
  secret: String(row.secret),
  created_at: String(row.created_at),
  updated_at: String(row.updated_at),
})

export class MetadataStore {
  private constructor(private readonly adapter: DbAdapter) {}

  static async create(options: DatabaseOptions) {
    const adapter = await DbAdapter.create(options)
    const store = new MetadataStore(adapter)
    await store.initialize()
    return store
  }

  async close() {
    await this.adapter.close()
  }

  private async initialize() {
    for (const migration of migrations) {
      await this.adapter.exec(migration)
    }
  }

  async ensureOrg(slug: string) {
    const existing = await this.adapter.get<Record<string, unknown>>("SELECT * FROM mesa_orgs WHERE slug = ?", [slug])
    if (existing) {
      return {
        slug,
        name: String(existing.name),
        created_at: String(existing.created_at),
      }
    }

    const createdAt = nowIso()
    await this.adapter.exec("INSERT INTO mesa_orgs (slug, name, created_at) VALUES (?, ?, ?)", [slug, slug, createdAt])
    return {
      slug,
      name: slug,
      created_at: createdAt,
    }
  }

  async getOrg(slug: string) {
    const row = await this.adapter.get<Record<string, unknown>>("SELECT * FROM mesa_orgs WHERE slug = ?", [slug])
    if (!row) {
      return null
    }

    return {
      slug,
      name: String(row.name),
      created_at: String(row.created_at),
    }
  }

  async listApiKeys(org: string) {
    const rows = await this.adapter.all<Record<string, unknown>>(
      "SELECT * FROM mesa_api_keys WHERE org_slug = ? ORDER BY created_at DESC",
      [org],
    )
    return rows.map(mapApiKey)
  }

  async getApiKeyByHash(org: string, keyHash: string) {
    const row = await this.adapter.get<Record<string, unknown>>(
      "SELECT * FROM mesa_api_keys WHERE org_slug = ? AND key_hash = ?",
      [org, keyHash],
    )
    return row ? mapApiKey(row) : null
  }

  async getApiKeyById(org: string, id: string) {
    const row = await this.adapter.get<Record<string, unknown>>(
      "SELECT * FROM mesa_api_keys WHERE org_slug = ? AND id = ?",
      [org, id],
    )
    return row ? mapApiKey(row) : null
  }

  async saveApiKey(record: {
    id: string
    org_slug: string
    name: string | null
    key_hash: string
    scopes: string[]
    repo_ids: string[] | null
    metadata: Record<string, unknown> | null
    tags: StringMap
    expires_at: string | null
  }) {
    await this.adapter.exec(
      `
        INSERT INTO mesa_api_keys (
          id, org_slug, name, key_hash, scopes_json, repo_ids_json, metadata_json, tags_json, last_used_at, expires_at, revoked_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        record.id,
        record.org_slug,
        record.name,
        record.key_hash,
        serializeJson(record.scopes),
        record.repo_ids ? serializeJson(record.repo_ids) : null,
        record.metadata ? serializeJson(record.metadata) : null,
        serializeJson(record.tags),
        null,
        record.expires_at,
        null,
        nowIso(),
      ],
    )
  }

  async updateApiKeyUsage(org: string, id: string) {
    await this.adapter.exec("UPDATE mesa_api_keys SET last_used_at = ? WHERE org_slug = ? AND id = ?", [nowIso(), org, id])
  }

  async updateApiKeyTags(org: string, id: string, tags: StringMap) {
    await this.adapter.exec("UPDATE mesa_api_keys SET tags_json = ? WHERE org_slug = ? AND id = ?", [
      serializeJson(tags),
      org,
      id,
    ])
  }

  async revokeApiKey(org: string, id: string) {
    await this.adapter.exec("UPDATE mesa_api_keys SET revoked_at = ? WHERE org_slug = ? AND id = ?", [nowIso(), org, id])
  }

  async listRepos(org: string) {
    const rows = await this.adapter.all<Record<string, unknown>>(
      "SELECT * FROM mesa_repos WHERE org_slug = ? ORDER BY created_at DESC",
      [org],
    )
    return rows.map(mapRepo)
  }

  async getRepoByName(org: string, repo: string) {
    const row = await this.adapter.get<Record<string, unknown>>(
      "SELECT * FROM mesa_repos WHERE org_slug = ? AND name = ?",
      [org, repo],
    )
    return row ? mapRepo(row) : null
  }

  async getRepoById(org: string, repoId: string) {
    const row = await this.adapter.get<Record<string, unknown>>(
      "SELECT * FROM mesa_repos WHERE org_slug = ? AND id = ?",
      [org, repoId],
    )
    return row ? mapRepo(row) : null
  }

  async saveRepo(repo: RepoRecord) {
    await this.adapter.exec(
      `
        INSERT INTO mesa_repos (id, org_slug, name, default_bookmark, head_change_id, created_at, tags_json)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
      [repo.id, repo.org, repo.name, repo.default_bookmark, repo.head_change_id, repo.created_at, serializeJson(repo.tags)],
    )
  }

  async updateRepo(repo: RepoRecord) {
    await this.adapter.exec(
      "UPDATE mesa_repos SET name = ?, default_bookmark = ?, head_change_id = ?, tags_json = ? WHERE id = ?",
      [repo.name, repo.default_bookmark, repo.head_change_id, serializeJson(repo.tags), repo.id],
    )
  }

  async deleteRepo(org: string, repoId: string) {
    for (const table of [
      "mesa_bookmarks",
      "mesa_changes",
      "mesa_snapshots",
    ]) {
      await this.adapter.exec(`DELETE FROM ${table} WHERE org_slug = ? AND repo_id = ?`, [org, repoId])
    }

    await this.adapter.exec("DELETE FROM mesa_repos WHERE org_slug = ? AND id = ?", [org, repoId])
  }

  async countRepos(org: string) {
    const row = await this.adapter.get<{ count: number | string }>("SELECT COUNT(*) AS count FROM mesa_repos WHERE org_slug = ?", [org])
    return Number(row?.count ?? 0)
  }

  async listBookmarks(org: string, repoId: string) {
    const rows = await this.adapter.all<Record<string, unknown>>(
      "SELECT * FROM mesa_bookmarks WHERE org_slug = ? AND repo_id = ? ORDER BY name ASC",
      [org, repoId],
    )
    return rows.map(mapBookmark)
  }

  async getBookmark(org: string, repoId: string, name: string) {
    const row = await this.adapter.get<Record<string, unknown>>(
      "SELECT * FROM mesa_bookmarks WHERE org_slug = ? AND repo_id = ? AND name = ?",
      [org, repoId, name],
    )
    return row ? mapBookmark(row) : null
  }

  async saveBookmark(org: string, repoId: string, bookmark: BookmarkRecord) {
    const id = `${repoId}:${bookmark.name}`
    const existing = await this.getBookmark(org, repoId, bookmark.name)

    if (existing) {
      await this.adapter.exec(
        "UPDATE mesa_bookmarks SET change_id = ?, is_default = ?, updated_at = ? WHERE id = ?",
        [bookmark.change_id, bookmark.is_default ? 1 : 0, nowIso(), id],
      )
      return
    }

    const timestamp = nowIso()
    await this.adapter.exec(
      `
        INSERT INTO mesa_bookmarks (id, org_slug, repo_id, name, change_id, is_default, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [id, org, repoId, bookmark.name, bookmark.change_id, bookmark.is_default ? 1 : 0, timestamp, timestamp],
    )
  }

  async deleteBookmark(org: string, repoId: string, name: string) {
    await this.adapter.exec("DELETE FROM mesa_bookmarks WHERE org_slug = ? AND repo_id = ? AND name = ?", [org, repoId, name])
  }

  async listChanges(org: string, repoId: string) {
    const rows = await this.adapter.all<Record<string, unknown>>(
      "SELECT * FROM mesa_changes WHERE org_slug = ? AND repo_id = ? ORDER BY updated_at DESC",
      [org, repoId],
    )
    return rows.map(mapChange)
  }

  async getChange(org: string, repoId: string, changeId: string) {
    const row = await this.adapter.get<Record<string, unknown>>(
      "SELECT * FROM mesa_changes WHERE org_slug = ? AND repo_id = ? AND id = ?",
      [org, repoId, changeId],
    )
    return row ? mapChange(row) : null
  }

  async saveChange(change: ChangeRecord) {
    await this.adapter.exec(
      `
        INSERT INTO mesa_changes (
          id, org_slug, repo_id, message, author_json, committer_json, parents_json, created_at, updated_at, current_commit_oid, snapshot_id, is_conflicted, conflicts_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        change.id,
        change.org_slug,
        change.repo_id,
        change.message,
        serializeJson(change.author),
        serializeJson(change.committer),
        serializeJson(change.parents),
        change.created_at,
        change.updated_at,
        change.current_commit_oid,
        change.snapshot_id,
        change.is_conflicted ? 1 : 0,
        serializeJson(change.conflicts),
      ],
    )
  }

  async updateChange(change: ChangeRecord) {
    await this.adapter.exec(
      `
        UPDATE mesa_changes
        SET message = ?, author_json = ?, committer_json = ?, parents_json = ?, updated_at = ?, current_commit_oid = ?, snapshot_id = ?, is_conflicted = ?, conflicts_json = ?
        WHERE id = ? AND org_slug = ? AND repo_id = ?
      `,
      [
        change.message,
        serializeJson(change.author),
        serializeJson(change.committer),
        serializeJson(change.parents),
        change.updated_at,
        change.current_commit_oid,
        change.snapshot_id,
        change.is_conflicted ? 1 : 0,
        serializeJson(change.conflicts),
        change.id,
        change.org_slug,
        change.repo_id,
      ],
    )
  }

  async getSnapshot(org: string, repoId: string, snapshotId: string) {
    const row = await this.adapter.get<Record<string, unknown>>(
      "SELECT * FROM mesa_snapshots WHERE org_slug = ? AND repo_id = ? AND id = ?",
      [org, repoId, snapshotId],
    )
    return row ? mapSnapshot(row) : null
  }

  async saveSnapshot(snapshot: SnapshotRecord) {
    await this.adapter.exec(
      `
        INSERT INTO mesa_snapshots (id, org_slug, repo_id, manifest_key, file_count, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
      [snapshot.id, snapshot.org_slug, snapshot.repo_id, snapshot.manifest_key, snapshot.file_count, snapshot.created_at],
    )
  }

  async listWebhookTargets(org: string) {
    const rows = await this.adapter.all<Record<string, unknown>>(
      "SELECT * FROM mesa_webhook_targets WHERE org_slug = ? ORDER BY created_at DESC",
      [org],
    )
    return rows.map(mapWebhookTarget)
  }

  async getWebhookTarget(org: string, targetId: string) {
    const row = await this.adapter.get<Record<string, unknown>>(
      "SELECT * FROM mesa_webhook_targets WHERE org_slug = ? AND id = ?",
      [org, targetId],
    )
    return row ? mapWebhookTarget(row) : null
  }

  async saveWebhookTarget(target: WebhookTargetRecord) {
    await this.adapter.exec(
      `
        INSERT INTO mesa_webhook_targets (id, org_slug, name, url, events_json, repo_ids_json, secret, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        target.id,
        target.org_slug,
        target.name,
        target.url,
        serializeJson(target.events),
        target.repo_ids ? serializeJson(target.repo_ids) : null,
        target.secret,
        target.created_at,
        target.updated_at,
      ],
    )
  }

  async updateWebhookTarget(target: WebhookTargetRecord) {
    await this.adapter.exec(
      `
        UPDATE mesa_webhook_targets
        SET name = ?, url = ?, events_json = ?, repo_ids_json = ?, updated_at = ?
        WHERE id = ? AND org_slug = ?
      `,
      [
        target.name,
        target.url,
        serializeJson(target.events),
        target.repo_ids ? serializeJson(target.repo_ids) : null,
        target.updated_at,
        target.id,
        target.org_slug,
      ],
    )
  }

  async deleteWebhookTarget(org: string, targetId: string) {
    await this.adapter.exec("DELETE FROM mesa_webhook_targets WHERE org_slug = ? AND id = ?", [org, targetId])
  }

  async saveWebhookDelivery(delivery: DeliveryRecord) {
    await this.adapter.exec(
      `
        INSERT INTO mesa_webhook_deliveries (id, org_slug, target_id, event_id, event_type, response_status, response_body, error_message, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        delivery.id,
        delivery.org_slug,
        delivery.target_id,
        delivery.event_id,
        delivery.event_type,
        delivery.response_status,
        delivery.response_body,
        delivery.error_message,
        delivery.created_at,
      ],
    )
  }
}
