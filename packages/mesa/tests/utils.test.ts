import * as mesaPackage from "../src/index.js"
import {
  InvalidApiUrlError,
  InvalidOptionsError,
  MesaApiError,
  MesaWebhookVerificationError,
  MissingApiKeyError,
  MissingWebhookSecretError,
  OrgResolutionError,
  isMesaApiError,
} from "../src/errors.js"
import { ROOT_CHANGE_ID, ROOT_COMMIT_OID, webhookEventNames } from "../src/types.js"
import {
  applyTagPatch,
  basename,
  decodeCursor,
  dirname,
  encodeCursor,
  ensurePerson,
  fromBase64,
  isTextLike,
  joinRepoPath,
  matchesTagFilter,
  normalizeRepoPath,
  normalizeTags,
  paginate,
  parseTagFilter,
  resolveSqliteFile,
  sha256Hex,
  stableStringify,
  toBase64,
} from "../src/utils.js"

describe("package exports and utils", () => {
  it("re-exports the public runtime surface", () => {
    expect(mesaPackage.Mesa).toBeTypeOf("function")
    expect(mesaPackage.MesaFileSystem).toBeTypeOf("function")
    expect(mesaPackage.mesaRestRoutes.bookmarks.merge.path).toBe("/:org/:repo/bookmarks/merge")
    expect(mesaPackage.BookmarkCreatedPayloadSchema).toBeDefined()
    expect(mesaPackage.webhookEventNames).toEqual(webhookEventNames)
  })

  it("handles hash, base64, people, tags, and cursors", () => {
    expect(sha256Hex("hello")).toBe("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824")

    const bytes = new Uint8Array([104, 101, 108, 108, 111])
    const base64 = toBase64(bytes)
    expect(base64).toBe("aGVsbG8=")
    expect(Array.from(fromBase64(base64))).toEqual(Array.from(bytes))

    expect(ensurePerson(undefined, "Mesa", "mesa@example.com")).toEqual({
      name: "Mesa",
      email: "mesa@example.com",
    })
    expect(ensurePerson({ name: "A", email: "a@example.com", date: "2026-01-01" }, "Mesa", "mesa@example.com")).toEqual({
      name: "A",
      email: "a@example.com",
      date: "2026-01-01",
    })

    expect(normalizeTags(undefined)).toEqual({})
    expect(applyTagPatch({ keep: "yes" }, undefined)).toEqual({ keep: "yes" })
    expect(applyTagPatch({ keep: "yes", drop: "soon" }, { add: "now", drop: null })).toEqual({
      keep: "yes",
      add: "now",
    })

    const cursor = encodeCursor(42)
    expect(decodeCursor(cursor)).toBe(42)
    expect(decodeCursor("not-valid")).toBe(0)
    expect(decodeCursor(undefined)).toBe(0)
    expect(paginate([1, 2, 3], undefined, 0)).toEqual({
      items: [1, 2, 3],
      next_cursor: null,
      has_more: false,
    })
  })

  it("normalizes repository paths safely", () => {
    expect(normalizeRepoPath()).toBe("")
    expect(normalizeRepoPath(".")).toBe("")
    expect(normalizeRepoPath("/nested/./file.txt")).toBe("nested/file.txt")
    expect(joinRepoPath("nested", "folder", "file.txt")).toBe("nested/folder/file.txt")
    expect(dirname("nested/folder/file.txt")).toBe("nested/folder")
    expect(dirname("/")).toBe("")
    expect(dirname("file.txt")).toBe("")
    expect(basename("nested/folder/file.txt")).toBe("file.txt")
    expect(basename("")).toBe("")
    expect(() => normalizeRepoPath("../escape")).toThrow(InvalidOptionsError)
  })

  it("supports sqlite path resolution, text detection, and stable json ordering", () => {
    expect(resolveSqliteFile()).toContain(pathFragment(".mesa/metadata.sqlite"))
    expect(resolveSqliteFile("file:./relative.sqlite")).toContain(pathFragment("relative.sqlite"))
    expect(resolveSqliteFile("./plain.sqlite")).toContain(pathFragment("plain.sqlite"))

    expect(isTextLike(new Uint8Array([65, 66, 67]))).toBe(true)
    expect(isTextLike(new Uint8Array([65, 0, 67]))).toBe(false)

    expect(stableStringify({ b: 2, a: [3, { d: 4, c: 5 }] })).toBe('{"a":[3,{"c":5,"d":4}],"b":2}')
  })

  it("parses and matches tag filters", () => {
    expect(parseTagFilter(undefined)).toEqual({})
    const filter = parseTagFilter(" team = platform , tier = core , empty ")
    expect(filter).toEqual({
      team: "platform",
      tier: "core",
      empty: "",
    })
    expect(matchesTagFilter({ team: "platform", tier: "core" }, filter)).toBe(false)
    expect(matchesTagFilter({ team: "platform", tier: "core", empty: "" }, filter)).toBe(true)
  })

  it("exposes stable root constants", () => {
    expect(ROOT_CHANGE_ID).toHaveLength(32)
    expect(ROOT_COMMIT_OID).toHaveLength(64)
    expect(webhookEventNames).toContain("push")
  })
})

describe("errors", () => {
  it("builds typed mesa errors", () => {
    const missingKey = new MissingApiKeyError("CUSTOM_ENV")
    expect(missingKey.name).toBe("MissingApiKeyError")
    expect(missingKey.code).toBe("MISSING_API_KEY")
    expect(missingKey.message).toContain("CUSTOM_ENV")

    const invalidUrl = new InvalidApiUrlError("not-a-url")
    expect(invalidUrl.code).toBe("INVALID_API_URL")

    const invalidOptions = new InvalidOptionsError("bad config")
    expect(invalidOptions.code).toBe("INVALID_OPTIONS")

    const orgResolution = new OrgResolutionError("cannot resolve org")
    expect(orgResolution.code).toBe("ORG_RESOLUTION_FAILED")

    const webhookVerification = new MesaWebhookVerificationError("bad signature")
    expect(webhookVerification.code).toBe("WEBHOOK_VERIFICATION_FAILED")

    const missingSecret = new MissingWebhookSecretError()
    expect(missingSecret.code).toBe("MISSING_WEBHOOK_SECRET")
  })

  it("supports MesaApiError type guards", () => {
    const apiError = new MesaApiError(409, "CONFLICT", "Already exists", { repo: "demo" })
    expect(isMesaApiError(apiError)).toBe(true)
    expect(apiError.status).toBe(409)
    expect(apiError.details).toEqual({ repo: "demo" })
    expect(isMesaApiError(new Error("plain"))).toBe(false)
  })
})

const pathFragment = (value: string) => value.replace(/\\/g, "/")
