import { randomBytes } from "node:crypto"

export function randomId(prefix: string): string {
  return `${prefix}_${randomBytes(8).toString("hex")}`
}

export function now(): string {
  return new Date().toISOString()
}
