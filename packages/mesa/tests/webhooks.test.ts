import {
  BookmarkMovedPayloadSchema,
  PushPayloadSchema,
  RepoUpdatedPayloadSchema,
  WebhookEventSchema,
} from "../src/webhooks.js"

describe("webhook schemas", () => {
  it("parses supported webhook payloads", () => {
    expect(
      RepoUpdatedPayloadSchema.parse({
        repo: {
          id: "repo-1",
          org: "acme",
          name: "mesa",
          default_bookmark: "main",
          head_change_id: "c1",
          created_at: "2026-05-01T00:00:00.000Z",
          tags: { team: "platform" },
        },
        before: {
          name: "mesa-old",
          default_bookmark: "main",
          tags: { team: "legacy" },
        },
        after: {
          name: "mesa",
          default_bookmark: "stable",
          tags: { team: "platform" },
        },
      }),
    ).toMatchObject({
      repo: {
        name: "mesa",
      },
      before: {
        name: "mesa-old",
      },
    })

    expect(
      BookmarkMovedPayloadSchema.parse({
        bookmark: {
          name: "main",
          is_default: true,
          change_id: "change-2",
          commit_oid: "commit-2",
        },
        from: {
          change_id: "change-1",
          commit_oid: "commit-1",
        },
      }),
    ).toMatchObject({
      bookmark: {
        change_id: "change-2",
      },
    })

    expect(
      PushPayloadSchema.parse({
        updates: [
          {
            ref: "refs/heads/main",
            bookmark: "main",
            before: null,
            after: "commit-1",
            action: "created",
          },
        ],
        reconciliation: {
          reconciled_commit_count: 1,
          touched_change_count: 1,
          changes_created_count: 1,
          evolog_inserted_count: 0,
          invalid_change_id_header_count: 0,
          dirty_change_skip_count: 0,
        },
      }),
    ).toMatchObject({
      updates: [{ action: "created" }],
    })
  })

  it("validates webhook events by type", () => {
    const event = WebhookEventSchema.parse({
      id: "evt-1",
      occurred_at: "2026-05-01T00:00:00.000Z",
      organization: {
        id: "org-1",
        slug: "acme",
        name: "Acme",
      },
      repository: null,
      type: "push",
      data: {
        updates: [],
        reconciliation: {
          reconciled_commit_count: 0,
          touched_change_count: 0,
          changes_created_count: 0,
          evolog_inserted_count: 0,
          invalid_change_id_header_count: 0,
          dirty_change_skip_count: 0,
        },
      },
    })

    expect(event.type).toBe("push")
    expect(() =>
      WebhookEventSchema.parse({
        ...event,
        type: "repo.created",
        data: {
          updates: [],
        },
      }),
    ).toThrow()
  })
})
