import { seedS3Object } from "./setup.js"
import { S3Storage } from "../src/storage.js"
import { sha256Hex } from "../src/utils.js"

describe("S3Storage", () => {
  it("stores and reads blobs and manifests through the S3 client", async () => {
    const storage = new S3Storage({
      provider: "s3",
      bucket: "mesa-tests",
      prefix: "suite",
    })

    const blob = new Uint8Array([1, 2, 3, 4])
    const stored = await storage.putBlob(blob)
    expect(stored).toEqual({
      sha: sha256Hex(blob),
      size: 4,
      key: `suite/blobs/${sha256Hex(blob)}`,
    })

    expect(Array.from(await storage.getBlob(stored.sha))).toEqual([1, 2, 3, 4])

    const manifest = await storage.putManifest("repo-1", {
      created_at: "2026-05-01T00:00:00.000Z",
      entries: {
        "README.md": {
          type: "file",
          sha: stored.sha,
          size: stored.size,
          mode: "100644",
        },
      },
    })

    const loadedManifest = await storage.getManifest(manifest.key)
    expect(loadedManifest.entries["README.md"]?.sha).toBe(stored.sha)
    expect(loadedManifest.created_at).toBe("2026-05-01T00:00:00.000Z")

    const empty = await storage.createEmptyManifest("repo-1")
    expect((await storage.getManifest(empty.key)).entries).toEqual({})

    const duplicate = await storage.putBlob(blob)
    expect(duplicate.key).toBe(stored.key)
  })

  it("accepts transformToByteArray bodies and rejects unsupported ones", async () => {
    const storage = new S3Storage({
      provider: "s3",
      bucket: "mesa-tests",
      prefix: "suite",
    })

    seedS3Object("mesa-tests", "suite/blobs/from-transform", {
      transformToByteArray: async () => new Uint8Array([7, 8, 9]),
    })

    expect(Array.from(await storage.getBlob("from-transform"))).toEqual([7, 8, 9])

    seedS3Object("mesa-tests", "suite/blobs/unsupported", 123)
    await expect(storage.getBlob("unsupported")).rejects.toThrow("Unsupported S3 response body.")
  })

  it("uses explicit credentials when they are provided", async () => {
    const storage = new S3Storage({
      provider: "s3",
      bucket: "mesa-tests",
      region: "eu-west-1",
      endpoint: "https://s3.example.test",
      accessKeyId: "key-id",
      secretAccessKey: "secret",
      sessionToken: "token",
      forcePathStyle: true,
      prefix: "creds",
    })

    const blob = new Uint8Array([9, 9, 9])
    const stored = await storage.putBlob(blob)
    expect(stored.key).toBe(`creds/blobs/${sha256Hex(blob)}`)
  })
})
