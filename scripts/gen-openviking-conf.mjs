#!/usr/bin/env node
// Generate infra/openviking/ov.conf (git-ignored, holds the Voyage key) from the
// committed template + the repo-root .env. Run by `pnpm viking:up`.
import { readFileSync, writeFileSync, existsSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const ENV = resolve(ROOT, ".env")
const TEMPLATE = resolve(ROOT, "infra/openviking/ov.conf.template.json")
const OUT = resolve(ROOT, "infra/openviking/ov.conf")

const parseEnv = (path) => {
  const out = {}
  if (!existsSync(path)) return out
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "")
  }
  return out
}

const env = { ...parseEnv(ENV), ...process.env }
const voyage = env.VOYAGE_API_KEY
const rootKey = env.PAPERCLIP_VIKING_API_KEY || "ov-demo-key"

if (!voyage) {
  console.error(
    "[viking] VOYAGE_API_KEY not found in .env — OpenViking needs an embedding backend.\n" +
      "         Add VOYAGE_API_KEY=... to .env (or edit the template for another provider)."
  )
  process.exit(1)
}

const conf = readFileSync(TEMPLATE, "utf8")
  .replaceAll("__VOYAGE_API_KEY__", voyage)
  .replaceAll("__ROOT_API_KEY__", rootKey)

// Validate it's still valid JSON after substitution.
JSON.parse(conf)
writeFileSync(OUT, conf)
console.log(`[viking] wrote ${OUT} (voyage embeddings, root key ${rootKey === "ov-demo-key" ? "default" : "from .env"})`)
