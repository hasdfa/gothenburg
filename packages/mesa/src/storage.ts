import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3"
import type { StorageOptions } from "./types.js"
import { nowIso, sha256Hex, stableStringify } from "./utils.js"

export type ManifestEntry = {
  type: "file" | "symlink"
  sha: string
  size: number
  mode: "100644" | "100755" | "120000"
}

export type SnapshotManifest = {
  created_at: string
  entries: Record<string, ManifestEntry>
}

const readBody = async (body: unknown): Promise<Uint8Array> => {
  if (body instanceof Uint8Array) {
    return body
  }

  if (typeof body === "string") {
    return Buffer.from(body)
  }

  if (body && typeof body === "object" && "transformToByteArray" in body && typeof body.transformToByteArray === "function") {
    return body.transformToByteArray()
  }

  throw new Error("Unsupported S3 response body.")
}

export class S3Storage {
  readonly bucket: string
  readonly prefix: string
  private readonly client: S3Client

  constructor(options: StorageOptions) {
    this.bucket = options.bucket
    this.prefix = options.prefix?.replace(/^\/+|\/+$/g, "") ?? ""
    this.client = new S3Client({
      region: options.region ?? process.env.AWS_REGION ?? "us-east-1",
      endpoint: options.endpoint,
      forcePathStyle: options.forcePathStyle,
      credentials:
        options.accessKeyId || options.secretAccessKey
          ? {
              accessKeyId: options.accessKeyId ?? process.env.AWS_ACCESS_KEY_ID ?? "",
              secretAccessKey: options.secretAccessKey ?? process.env.AWS_SECRET_ACCESS_KEY ?? "",
              sessionToken: options.sessionToken ?? process.env.AWS_SESSION_TOKEN,
            }
          : undefined,
    })
  }

  private keyFor(suffix: string) {
    return this.prefix ? `${this.prefix}/${suffix}` : suffix
  }

  async putBlob(bytes: Uint8Array) {
    const sha = sha256Hex(bytes)
    const key = this.keyFor(`blobs/${sha}`)

    if (!(await this.exists(key))) {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: bytes,
        }),
      )
    }

    return {
      sha,
      size: bytes.byteLength,
      key,
    }
  }

  async getBlob(sha: string) {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: this.keyFor(`blobs/${sha}`),
    })

    const response = await this.client.send(command)
    return readBody(response.Body)
  }

  async putManifest(repoId: string, manifest: SnapshotManifest) {
    const snapshotId = sha256Hex(stableStringify(manifest.entries))
    const key = this.keyFor(`manifests/${repoId}/${snapshotId}.json`)

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: JSON.stringify(manifest),
        ContentType: "application/json",
      }),
    )

    return {
      snapshotId,
      key,
    }
  }

  async getManifest(key: string): Promise<SnapshotManifest> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    )

    return JSON.parse(Buffer.from(await readBody(response.Body)).toString("utf8")) as SnapshotManifest
  }

  async createEmptyManifest(repoId: string) {
    return this.putManifest(repoId, {
      created_at: nowIso(),
      entries: {},
    })
  }

  private async exists(key: string) {
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      )

      return true
    } catch {
      return false
    }
  }
}
