import { createHash, randomBytes } from "node:crypto"
import path from "node:path"
import { InvalidOptionsError } from "./errors.js"
import type { NullableStringMap, Person, StringMap } from "./types.js"

export const nowIso = () => new Date().toISOString()

export const sha256Hex = (value: string | Uint8Array) =>
  createHash("sha256").update(value).digest("hex")

export const randomHex = (bytes = 16) => randomBytes(bytes).toString("hex")

export const toBase64 = (value: Uint8Array) => Buffer.from(value).toString("base64")

export const fromBase64 = (value: string) => Buffer.from(value, "base64")

export const ensurePerson = (person: Person | undefined, fallbackName: string, fallbackEmail: string): Person => ({
  name: person?.name ?? fallbackName,
  email: person?.email ?? fallbackEmail,
  ...(person?.date ? { date: person.date } : {}),
})

export const normalizeTags = (value: StringMap | undefined) => ({ ...(value ?? {}) })

export const applyTagPatch = (current: StringMap, patch: NullableStringMap | undefined): StringMap => {
  const next = { ...current }

  if (!patch) {
    return next
  }

  for (const [key, value] of Object.entries(patch)) {
    if (value === null) {
      delete next[key]
      continue
    }

    next[key] = value
  }

  return next
}

export const encodeCursor = (offset: number) => Buffer.from(String(offset), "utf8").toString("base64")

export const decodeCursor = (cursor: string | undefined) => {
  if (!cursor) {
    return 0
  }

  const value = Number.parseInt(Buffer.from(cursor, "base64").toString("utf8"), 10)
  return Number.isFinite(value) && value >= 0 ? value : 0
}

export const paginate = <T>(items: T[], cursor: string | undefined, limit = 100) => {
  const start = decodeCursor(cursor)
  const safeLimit = Math.max(0, Math.min(limit || 100, 100))
  const page = safeLimit === 0 ? items.slice(start) : items.slice(start, start + safeLimit)
  const nextOffset = start + page.length

  return {
    items: page,
    next_cursor: nextOffset < items.length ? encodeCursor(nextOffset) : null,
    has_more: nextOffset < items.length,
  }
}

export const normalizeRepoPath = (input?: string) => {
  if (!input || input === "/") {
    return ""
  }

  const trimmed = input.replace(/\\/g, "/").replace(/^\/+/, "")
  const normalized = path.posix.normalize(trimmed)

  if (normalized === "." || normalized === "/") {
    return ""
  }

  if (normalized.startsWith("../") || normalized === "..") {
    throw new InvalidOptionsError(`Path escapes repository root: ${input}`)
  }

  return normalized
}

export const joinRepoPath = (...segments: string[]) => normalizeRepoPath(segments.filter(Boolean).join("/"))

export const dirname = (input: string) => {
  const normalized = normalizeRepoPath(input)
  if (!normalized) {
    return ""
  }

  const dir = path.posix.dirname(normalized)
  return dir === "." ? "" : dir
}

export const basename = (input: string) => {
  const normalized = normalizeRepoPath(input)
  return normalized ? path.posix.basename(normalized) : ""
}

export const resolveSqliteFile = (url?: string) => {
  if (!url) {
    return path.resolve(".mesa/metadata.sqlite")
  }

  if (url.startsWith("file:")) {
    return path.resolve(url.slice("file:".length))
  }

  return path.resolve(url)
}

export const isTextLike = (value: Uint8Array) => {
  for (const byte of value) {
    if (byte === 0) {
      return false
    }
  }

  return true
}

export const stableStringify = (value: unknown): string => {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value)
  }

  if (Array.isArray(value)) {
    return `[${value.map((entry) => stableStringify(entry)).join(",")}]`
  }

  const entries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) => left.localeCompare(right))
  return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`).join(",")}}`
}

export const parseTagFilter = (input: string | undefined) => {
  if (!input) {
    return {}
  }

  return Object.fromEntries(
    input
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => {
        const [key, value] = entry.split("=", 2)
        return [key.trim(), (value ?? "").trim()]
      }),
  )
}

export const matchesTagFilter = (tags: StringMap, filter: Record<string, string>) =>
  Object.entries(filter).every(([key, value]) => tags[key] === value)

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
