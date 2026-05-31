import os from "node:os"
import path from "node:path"
import { mkdtemp, rm } from "node:fs/promises"
import { randomUUID } from "node:crypto"
import { vi } from "vitest"
import { Mesa } from "../src/mesa.js"
import type { MesaOptions } from "../src/types.js"

export const createTestMesa = async (options: Partial<MesaOptions> = {}) => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "mesa-tests-"))
  const fetch = vi.fn(async () => new Response("ok", { status: 202 }))

  const mesa = new Mesa({
    org: "acme",
    storage: {
      provider: "s3",
      bucket: "mesa-tests",
      prefix: randomUUID(),
    },
    database: {
      provider: "sqlite",
      url: `file:${path.join(tempDir, "metadata.sqlite")}`,
    },
    fetch,
    publicBaseUrl: "https://mesa.test",
    webhookSecret: "whsec_local_test",
    userAgent: "mesa-tests",
    ...options,
  })

  const close = async () => {
    const engine = await (mesa as unknown as { enginePromise: Promise<{ close(): Promise<void> }> }).enginePromise
    await engine.close()
    await rm(tempDir, { recursive: true, force: true })
  }

  return {
    mesa,
    fetch,
    tempDir,
    close,
  }
}

export const readJson = async <T>(response: Response) => response.json() as Promise<T>
