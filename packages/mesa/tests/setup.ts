import { afterEach, vi } from "vitest"

type CommandInput = {
  Bucket: string
  Key: string
  Body?: unknown
}

const s3Objects = new Map<string, unknown>()

const objectKey = (input: CommandInput) => `${input.Bucket}/${input.Key}`

const toStoredBody = async (body: unknown): Promise<unknown> => {
  if (body instanceof Uint8Array || typeof body === "string") {
    return body
  }

  if (body instanceof ArrayBuffer) {
    return new Uint8Array(body)
  }

  if (ArrayBuffer.isView(body)) {
    return new Uint8Array(body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength))
  }

  return body
}

export const seedS3Object = (bucket: string, key: string, body: unknown) => {
  s3Objects.set(`${bucket}/${key}`, body)
}

export const clearS3Objects = () => {
  s3Objects.clear()
}

vi.mock("@aws-sdk/client-s3", () => {
  class S3Client {
    async send(command: { input: CommandInput }) {
      const key = objectKey(command.input)

      if (command instanceof HeadObjectCommand) {
        if (!s3Objects.has(key)) {
          throw new Error("NotFound")
        }

        return {}
      }

      if (command instanceof PutObjectCommand) {
        s3Objects.set(key, await toStoredBody(command.input.Body))
        return {}
      }

      if (command instanceof GetObjectCommand) {
        if (!s3Objects.has(key)) {
          throw new Error("NotFound")
        }

        return {
          Body: s3Objects.get(key),
        }
      }

      throw new Error(`Unsupported S3 command: ${command.constructor.name}`)
    }
  }

  class HeadObjectCommand {
    constructor(readonly input: CommandInput) {}
  }

  class PutObjectCommand {
    constructor(readonly input: CommandInput) {}
  }

  class GetObjectCommand {
    constructor(readonly input: CommandInput) {}
  }

  return {
    S3Client,
    HeadObjectCommand,
    PutObjectCommand,
    GetObjectCommand,
  }
})

afterEach(() => {
  clearS3Objects()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})
