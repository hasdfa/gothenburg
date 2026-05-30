import { readFile, writeFile, mkdir } from "node:fs/promises"
import { dirname } from "node:path"
import type { AcpRegistry, AcpRegistryAgent } from "@gothenburg/protocol"

const REGISTRY_URL = "https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json"
const TTL_MS = 60 * 60 * 1000

type Cached = {
  data: AcpRegistry
  fetchedAt: number
}

export class AcpRegistryService {
  private cache: Cached | null = null
  private cachePath: string

  constructor(cachePath: string) {
    this.cachePath = cachePath
  }

  async getRegistry(): Promise<AcpRegistry> {
    if (this.cache && Date.now() - this.cache.fetchedAt < TTL_MS) {
      return this.cache.data
    }
    try {
      const response = await fetch(REGISTRY_URL)
      if (!response.ok) throw new Error(`Registry fetch failed: ${response.status}`)
      const raw = (await response.json()) as { version: string; agents: AcpRegistryAgent[] }
      const data: AcpRegistry = { version: raw.version, agents: raw.agents ?? [] }
      this.cache = { data, fetchedAt: Date.now() }
      await this.persistCache(data)
      return data
    } catch (err) {
      const fallback = await this.readPersistedCache()
      if (fallback) {
        this.cache = { data: fallback, fetchedAt: Date.now() }
        return fallback
      }
      throw err
    }
  }

  async getAgent(id: string): Promise<AcpRegistryAgent | null> {
    const registry = await this.getRegistry()
    return registry.agents.find((a) => a.id === id) ?? null
  }

  private async persistCache(data: AcpRegistry): Promise<void> {
    try {
      await mkdir(dirname(this.cachePath), { recursive: true })
      await writeFile(this.cachePath, JSON.stringify(data), "utf8")
    } catch {
      // best-effort
    }
  }

  private async readPersistedCache(): Promise<AcpRegistry | null> {
    try {
      const text = await readFile(this.cachePath, "utf8")
      return JSON.parse(text) as AcpRegistry
    } catch {
      return null
    }
  }
}
