import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"
import { readFileSync, writeFileSync, existsSync, mkdirSync, chmodSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"

/**
 * AES-256-GCM encryption for stored secrets (API tokens, payment-card details).
 * Master key comes from PAPERCLIP_SECRET_KEY (base64, 32 bytes) or a generated,
 * 0600-permission key file under ~/.paperclip. Secrets are never logged or put
 * in the issue message stream — only the encrypted blob lives in the DB.
 */

let cachedKey: Buffer | null = null

const loadMasterKey = (): Buffer => {
  if (cachedKey) return cachedKey
  const env = process.env.PAPERCLIP_SECRET_KEY
  if (env) {
    const buf = Buffer.from(env, "base64")
    if (buf.length === 32) return (cachedKey = buf)
  }
  const keyPath = process.env.PAPERCLIP_SECRET_KEY_FILE ?? join(homedir(), ".paperclip", "secret.key")
  if (existsSync(keyPath)) {
    const buf = Buffer.from(readFileSync(keyPath, "utf8").trim(), "base64")
    if (buf.length === 32) return (cachedKey = buf)
  }
  const key = randomBytes(32)
  mkdirSync(dirname(keyPath), { recursive: true })
  writeFileSync(keyPath, key.toString("base64"), { mode: 0o600 })
  try {
    chmodSync(keyPath, 0o600)
  } catch {
    /* best effort */
  }
  return (cachedKey = key)
}

/** Encrypt → base64(iv | authTag | ciphertext). */
export const encryptSecret = (plaintext: string): string => {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", loadMasterKey(), iv)
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), enc]).toString("base64")
}

export const decryptSecret = (blob: string): string => {
  const raw = Buffer.from(blob, "base64")
  const iv = raw.subarray(0, 12)
  const tag = raw.subarray(12, 28)
  const enc = raw.subarray(28)
  const decipher = createDecipheriv("aes-256-gcm", loadMasterKey(), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8")
}
