/**
 * Generated REST operations — typed input/output mapping per OpenAPI operation.
 * Each entry records the path parameters, query parameters, request body,
 * and response payload so `Mesa.raw.*` callers can rely on the same surface.
 */
import type {
  BulkUpdateRepoTagsBody,
  BulkUpdateRepoTagsResponse,
  CreateApiKeyBody,
  CreateApiKeyResponse,
  CreateBookmarkBody,
  CreateBookmarkResponse,
  CreateChangeBody,
  CreateRepoBody,
  CreateWebhookTargetBody,
  CreateWebhookTargetResponse,
  DeleteBookmarkResponse,
  DeleteWebhookTargetResponse,
  GetChangeResponse,
  GetContentResponse,
  GetDiffQuery,
  GetDiffResponse,
  GetOrgResponse,
  ListApiKeysQuery,
  ListApiKeysResponse,
  ListBookmarksQuery,
  ListBookmarksResponse,
  ListChangesQuery,
  ListChangesResponse,
  ListReposQuery,
  ListReposResponse,
  ListWebhookTargetsQuery,
  ListWebhookTargetsResponse,
  MergeBookmarkBody,
  MergeBookmarkResponse,
  MoveBookmarkBody,
  MoveBookmarkResponse,
  Repo,
  RevokeApiKeyResponse,
  UpdateApiKeyBody,
  UpdateApiKeyResponse,
  UpdateChangeBody,
  UpdateRepoBody,
  UpdateWebhookTargetBody,
  WebhookTarget,
  WhoamiResponse,
} from "./schemas.js"

export type Operation<TPath, TQuery, TBody, TResponse> = {
  path: TPath
  query: TQuery
  body: TBody
  response: TResponse
}

export type Operations = {
  whoami: Operation<Record<string, never>, Record<string, never>, undefined, WhoamiResponse>
  getOrg: Operation<{ org: string }, Record<string, never>, undefined, GetOrgResponse>
  listApiKeys: Operation<{ org: string }, ListApiKeysQuery, undefined, ListApiKeysResponse>
  createApiKey: Operation<{ org: string }, Record<string, never>, CreateApiKeyBody, CreateApiKeyResponse>
  revokeApiKey: Operation<{ org: string; id: string }, Record<string, never>, undefined, RevokeApiKeyResponse>
  updateApiKey: Operation<{ org: string; id: string }, Record<string, never>, UpdateApiKeyBody, UpdateApiKeyResponse>
  listRepos: Operation<{ org: string }, ListReposQuery, undefined, ListReposResponse>
  createRepo: Operation<{ org: string }, Record<string, never>, CreateRepoBody, Repo>
  getRepo: Operation<{ org: string; repo: string }, Record<string, never>, undefined, Repo>
  updateRepo: Operation<{ org: string; repo: string }, Record<string, never>, UpdateRepoBody, Repo>
  deleteRepo: Operation<{ org: string; repo: string }, Record<string, never>, undefined, { success: true }>
  bulkUpdateRepoTags: Operation<{ org: string }, Record<string, never>, BulkUpdateRepoTagsBody, BulkUpdateRepoTagsResponse>
  getContent: Operation<
    { org: string; repo: string },
    { change_id?: string; path?: string; depth?: number },
    undefined,
    GetContentResponse
  >
  listBookmarks: Operation<{ org: string; repo: string }, ListBookmarksQuery, undefined, ListBookmarksResponse>
  createBookmark: Operation<{ org: string; repo: string }, Record<string, never>, CreateBookmarkBody, CreateBookmarkResponse>
  deleteBookmark: Operation<{ org: string; repo: string; bookmark: string }, Record<string, never>, undefined, DeleteBookmarkResponse>
  moveBookmark: Operation<{ org: string; repo: string; bookmark: string }, Record<string, never>, MoveBookmarkBody, MoveBookmarkResponse>
  mergeBookmark: Operation<{ org: string; repo: string }, Record<string, never>, MergeBookmarkBody, MergeBookmarkResponse>
  listChanges: Operation<{ org: string; repo: string }, ListChangesQuery, undefined, ListChangesResponse>
  createChange: Operation<{ org: string; repo: string }, Record<string, never>, CreateChangeBody, GetChangeResponse>
  getChange: Operation<{ org: string; repo: string; change_id: string }, Record<string, never>, undefined, GetChangeResponse>
  updateChange: Operation<{ org: string; repo: string; change_id: string }, Record<string, never>, UpdateChangeBody, GetChangeResponse>
  getDiff: Operation<{ org: string; repo: string }, GetDiffQuery, undefined, GetDiffResponse>
  listWebhookTargets: Operation<{ org: string }, ListWebhookTargetsQuery, undefined, ListWebhookTargetsResponse>
  createWebhookTarget: Operation<{ org: string }, Record<string, never>, CreateWebhookTargetBody, CreateWebhookTargetResponse>
  getWebhookTarget: Operation<{ org: string; webhookTargetId: string }, Record<string, never>, undefined, WebhookTarget>
  updateWebhookTarget: Operation<{ org: string; webhookTargetId: string }, Record<string, never>, UpdateWebhookTargetBody, WebhookTarget>
  deleteWebhookTarget: Operation<{ org: string; webhookTargetId: string }, Record<string, never>, undefined, DeleteWebhookTargetResponse>
}

export type OperationName = keyof Operations
export type OperationInput<TName extends OperationName> = Pick<Operations[TName], "path" | "query" | "body">
export type OperationOutput<TName extends OperationName> = Operations[TName]["response"]
