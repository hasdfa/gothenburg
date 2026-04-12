import { Schema } from "effect"
import { AgentAssignmentId, AgentId } from "./agent"
import { TaskId } from "./task"

export const SessionId = Schema.String.pipe(Schema.brand("SessionId"))
export type SessionId = typeof SessionId.Type

export const SessionStatus = Schema.Literal(
  "pending",
  "running",
  "grading",
  "iterating",
  "completed",
  "failed",
  "cancelled"
)
export type SessionStatus = typeof SessionStatus.Type

export const Session = Schema.Struct({
  id: SessionId,
  assignmentId: AgentAssignmentId,
  taskId: TaskId,
  agentId: AgentId,
  status: SessionStatus,
  inputTokens: Schema.Number,
  outputTokens: Schema.Number,
  startedAt: Schema.NullOr(Schema.DateFromString),
  completedAt: Schema.NullOr(Schema.DateFromString),
  elapsedMs: Schema.Number,
  output: Schema.String,
  errorMessage: Schema.String,
  createdAt: Schema.DateFromString,
  updatedAt: Schema.DateFromString,
})
export type Session = typeof Session.Type

export const SessionEventType = Schema.Literal(
  "status_change",
  "tool_call_start",
  "tool_call_end",
  "stdout",
  "stderr",
  "agent_message",
  "error",
  "token_usage"
)
export type SessionEventType = typeof SessionEventType.Type

export const SessionEventId = Schema.String.pipe(Schema.brand("SessionEventId"))
export type SessionEventId = typeof SessionEventId.Type

export const SessionEvent = Schema.Struct({
  id: SessionEventId,
  sessionId: SessionId,
  type: SessionEventType,
  timestamp: Schema.DateFromString,
  elapsedMs: Schema.Number,
  data: Schema.Record({ key: Schema.String, value: Schema.Unknown }),
})
export type SessionEvent = typeof SessionEvent.Type

export const CreateSessionRequest = Schema.Struct({
  assignmentId: AgentAssignmentId,
  taskId: TaskId,
  agentId: AgentId,
})
export type CreateSessionRequest = typeof CreateSessionRequest.Type

export const UpdateSessionRequest = Schema.Struct({
  status: Schema.optional(SessionStatus),
  output: Schema.optional(Schema.String),
  errorMessage: Schema.optional(Schema.String),
  inputTokens: Schema.optional(Schema.Number),
  outputTokens: Schema.optional(Schema.Number),
})
export type UpdateSessionRequest = typeof UpdateSessionRequest.Type
