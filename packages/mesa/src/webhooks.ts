import { z } from "zod"
import type {
  BookmarkCreatedPayload,
  BookmarkDeletedPayload,
  BookmarkMergedPayload,
  BookmarkMovedPayload,
  ChangeCreatedPayload,
  ChangeEvolvedPayload,
  PushPayload,
  RepoCreatedPayload,
  RepoDeletedPayload,
  RepoUpdatedPayload,
  WebhookEvent,
  WebhookEventName,
  WebhookEventOf,
  WebhookHandler,
} from "./types.js"

const OrganizationSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
})

const RepositorySchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string(),
})

const TagsSchema = z.record(z.string(), z.string())

const RepoSchema = z.object({
  id: z.string(),
  org: z.string(),
  name: z.string(),
  default_bookmark: z.string(),
  head_change_id: z.string(),
  created_at: z.string(),
  tags: TagsSchema,
})

const BookmarkSchema = z.object({
  name: z.string(),
  is_default: z.boolean(),
  change_id: z.string(),
  commit_oid: z.string(),
})

const PersonSchema = z.object({
  name: z.string(),
  email: z.string(),
  date: z.string().optional(),
})

const ChangeSchema = z.object({
  id: z.string(),
  current_commit_oid: z.string(),
  is_conflicted: z.boolean(),
  message: z.string(),
  author: PersonSchema,
  committer: PersonSchema,
  parents: z.array(z.string()),
  created_at: z.string(),
  updated_at: z.string(),
})

export const RepoCreatedPayloadSchema = z.object({
  repo: RepoSchema,
})

export const RepoUpdatedPayloadSchema = z.object({
  repo: RepoSchema,
  before: z.object({
    name: z.string(),
    default_bookmark: z.string(),
    tags: TagsSchema,
  }),
  after: z.object({
    name: z.string(),
    default_bookmark: z.string(),
    tags: TagsSchema,
  }),
})

export const RepoDeletedPayloadSchema = z.object({
  repo: RepoSchema,
})

export const BookmarkCreatedPayloadSchema = z.object({
  bookmark: BookmarkSchema,
})

export const BookmarkDeletedPayloadSchema = z.object({
  bookmark: BookmarkSchema,
})

export const BookmarkMovedPayloadSchema = z.object({
  bookmark: BookmarkSchema,
  from: z.object({
    change_id: z.string(),
    commit_oid: z.string(),
  }),
})

export const BookmarkMergedPayloadSchema = z.object({
  bookmark: BookmarkSchema,
})

export const ChangeCreatedPayloadSchema = z.object({
  change: ChangeSchema,
})

export const ChangeEvolvedPayloadSchema = z.object({
  change: ChangeSchema,
  previous_current_commit_oid: z.string(),
})

export const PushPayloadSchema = z.object({
  updates: z.array(
    z.object({
      ref: z.string(),
      bookmark: z.string(),
      before: z.string().nullable(),
      after: z.string().nullable(),
      action: z.enum(["created", "updated", "deleted"]),
    }),
  ),
  reconciliation: z.object({
    reconciled_commit_count: z.number(),
    touched_change_count: z.number(),
    changes_created_count: z.number(),
    evolog_inserted_count: z.number(),
    invalid_change_id_header_count: z.number(),
    dirty_change_skip_count: z.number(),
  }),
})

const buildVariant = <TName extends WebhookEventName, TSchema extends z.ZodTypeAny>(type: TName, data: TSchema) =>
  z.object({
    id: z.string(),
    occurred_at: z.string(),
    organization: OrganizationSchema,
    repository: RepositorySchema.nullable(),
    type: z.literal(type),
    data,
  })

export const WebhookEventSchema = z.discriminatedUnion("type", [
  buildVariant("repo.created", RepoCreatedPayloadSchema),
  buildVariant("repo.updated", RepoUpdatedPayloadSchema),
  buildVariant("repo.deleted", RepoDeletedPayloadSchema),
  buildVariant("bookmark.created", BookmarkCreatedPayloadSchema),
  buildVariant("bookmark.deleted", BookmarkDeletedPayloadSchema),
  buildVariant("bookmark.moved", BookmarkMovedPayloadSchema),
  buildVariant("bookmark.merged", BookmarkMergedPayloadSchema),
  buildVariant("change.created", ChangeCreatedPayloadSchema),
  buildVariant("change.evolved", ChangeEvolvedPayloadSchema),
  buildVariant("push", PushPayloadSchema),
])

export type RepoCreatedPayloadSchema = typeof RepoCreatedPayloadSchema
export type RepoUpdatedPayloadSchema = typeof RepoUpdatedPayloadSchema
export type RepoDeletedPayloadSchema = typeof RepoDeletedPayloadSchema
export type BookmarkCreatedPayloadSchema = typeof BookmarkCreatedPayloadSchema
export type BookmarkDeletedPayloadSchema = typeof BookmarkDeletedPayloadSchema
export type BookmarkMovedPayloadSchema = typeof BookmarkMovedPayloadSchema
export type BookmarkMergedPayloadSchema = typeof BookmarkMergedPayloadSchema
export type ChangeCreatedPayloadSchema = typeof ChangeCreatedPayloadSchema
export type ChangeEvolvedPayloadSchema = typeof ChangeEvolvedPayloadSchema
export type PushPayloadSchema = typeof PushPayloadSchema
export type WebhookEventSchema = typeof WebhookEventSchema

export type {
  BookmarkCreatedPayload,
  BookmarkDeletedPayload,
  BookmarkMergedPayload,
  BookmarkMovedPayload,
  ChangeCreatedPayload,
  ChangeEvolvedPayload,
  PushPayload,
  RepoCreatedPayload,
  RepoDeletedPayload,
  RepoUpdatedPayload,
  WebhookEvent,
  WebhookEventName,
  WebhookEventOf,
  WebhookHandler,
}
