import type { DB } from "../db/schema.js"
import { mapMessage, mapToolCall } from "../db/mappers.js"
import { now, randomId } from "../lib/ids.js"
import type { Message, MessageBlock, ToolCall, PlanEntry } from "@gothenburg/protocol"

export type MessageCreate = {
  issueId: string
  authorId: string
  authorType: "agent" | "human" | "system"
  content: string
}

export type ToolCallCreate = {
  messageId: string
  name: string
  input: unknown
  output?: unknown
  durationMs?: number
  success?: boolean
  error?: string | null
}

const toolCallsForMessage = (db: DB, messageId: string): ToolCall[] => {
  const rows = db
    .prepare("SELECT * FROM tool_calls WHERE message_id = ? ORDER BY timestamp")
    .all(messageId) as any[]
  return rows.map(mapToolCall)
}

const readBlocks = (db: DB, messageId: string): MessageBlock[] => {
  const row = db.prepare("SELECT blocks_json FROM messages WHERE id = ?").get(messageId) as
    | { blocks_json: string }
    | undefined
  if (!row) return []
  try {
    return JSON.parse(row.blocks_json) as MessageBlock[]
  } catch {
    return []
  }
}

const writeBlocks = (db: DB, messageId: string, blocks: MessageBlock[]): void => {
  db.prepare("UPDATE messages SET blocks_json = ? WHERE id = ?").run(
    JSON.stringify(blocks),
    messageId
  )
}

const last = <T>(arr: T[]): T | undefined => arr[arr.length - 1]

export const messageRepo = (db: DB) => ({
  listByIssue(issueId: string, opts: { since?: string } = {}): Message[] {
    const rows = (
      opts.since
        ? db
            .prepare(
              "SELECT * FROM messages WHERE issue_id = ? AND created_at > ? ORDER BY created_at"
            )
            .all(issueId, opts.since)
        : db
            .prepare("SELECT * FROM messages WHERE issue_id = ? ORDER BY created_at")
            .all(issueId)
    ) as any[]
    return rows.map((row) => mapMessage(row, toolCallsForMessage(db, row.id)))
  },
  get(id: string): Message | null {
    const row = db.prepare("SELECT * FROM messages WHERE id = ?").get(id) as any
    if (!row) return null
    return mapMessage(row, toolCallsForMessage(db, id))
  },
  create(input: MessageCreate): Message {
    const id = randomId("msg")
    db.prepare(
      `INSERT INTO messages (id, issue_id, author_id, author_type, content, blocks_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, input.issueId, input.authorId, input.authorType, input.content, "[]", now())
    return this.get(id)!
  },
  appendTextChunk(messageId: string, delta: string): { blockId: string } {
    const blocks = [...readBlocks(db, messageId)]
    const tail = last(blocks)
    if (tail && tail.type === "text" && tail.streaming) {
      const next: MessageBlock = { ...tail, content: tail.content + delta }
      blocks[blocks.length - 1] = next
      writeBlocks(db, messageId, blocks)
      return { blockId: tail.id }
    }
    const blockId = randomId("blk")
    blocks.push({ id: blockId, type: "text", content: delta, streaming: true })
    writeBlocks(db, messageId, blocks)
    return { blockId }
  },
  appendThoughtChunk(messageId: string, delta: string): { blockId: string } {
    const blocks = [...readBlocks(db, messageId)]
    const tail = last(blocks)
    if (tail && tail.type === "thought" && tail.streaming) {
      const next: MessageBlock = { ...tail, content: tail.content + delta }
      blocks[blocks.length - 1] = next
      writeBlocks(db, messageId, blocks)
      return { blockId: tail.id }
    }
    const blockId = randomId("blk")
    blocks.push({ id: blockId, type: "thought", content: delta, streaming: true })
    writeBlocks(db, messageId, blocks)
    return { blockId }
  },
  addToolCallBlock(messageId: string, toolCallId: string): { blockId: string } {
    const blocks = readBlocks(db, messageId)
    const blockId = randomId("blk")
    blocks.push({
      id: blockId,
      type: "tool_call",
      toolCallId,
      streaming: true,
    } as MessageBlock)
    writeBlocks(db, messageId, blocks)
    return { blockId }
  },
  addPlanBlock(messageId: string, entries: PlanEntry[]): { blockId: string } {
    const blocks = readBlocks(db, messageId)
    const blockId = randomId("blk")
    blocks.push({
      id: blockId,
      type: "plan",
      entries,
      streaming: true,
    } as MessageBlock)
    writeBlocks(db, messageId, blocks)
    return { blockId }
  },
  finalizeBlocks(messageId: string): void {
    const blocks = readBlocks(db, messageId)
    const next = blocks.map((b) => ({ ...b, streaming: false } as MessageBlock))
    writeBlocks(db, messageId, next)
  },
  finalizeBlockByToolCall(messageId: string, toolCallId: string): void {
    const blocks = readBlocks(db, messageId)
    const next = blocks.map((b) =>
      b.type === "tool_call" && b.toolCallId === toolCallId
        ? ({ ...b, streaming: false } as MessageBlock)
        : b
    )
    writeBlocks(db, messageId, next)
  },
  upsertToolCall(input: ToolCallCreate & { id?: string }): ToolCall {
    const id = input.id ?? randomId("tc")
    const existing = db.prepare("SELECT * FROM tool_calls WHERE id = ?").get(id) as any
    if (existing) {
      db.prepare(
        `UPDATE tool_calls SET output_json = ?, duration_ms = ?, success = ?, error = ? WHERE id = ?`
      ).run(
        JSON.stringify(input.output ?? null),
        input.durationMs ?? existing.duration_ms,
        input.success === undefined ? existing.success : input.success ? 1 : 0,
        input.error ?? null,
        id
      )
    } else {
      db.prepare(
        `INSERT INTO tool_calls (id, message_id, name, input_json, output_json, duration_ms, success, error, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        input.messageId,
        input.name,
        JSON.stringify(input.input ?? null),
        JSON.stringify(input.output ?? null),
        input.durationMs ?? 0,
        input.success === false ? 0 : 1,
        input.error ?? null,
        now()
      )
    }
    const row = db.prepare("SELECT * FROM tool_calls WHERE id = ?").get(id) as any
    return mapToolCall(row)
  },
})
