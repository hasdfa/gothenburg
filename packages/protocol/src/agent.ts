import { Schema } from "effect"
import { TaskId } from "./task"
import { ProviderId } from "./provider"

export const AgentId = Schema.String.pipe(Schema.brand("AgentId"))
export type AgentId = typeof AgentId.Type

export const Agent = Schema.Struct({
  id: AgentId,
  name: Schema.String,
  role: Schema.String,
  providerId: ProviderId,
  model: Schema.String,
  systemPrompt: Schema.String,
  allowedTools: Schema.Array(Schema.String),
  maxBudgetUsd: Schema.Number,
  maxSteps: Schema.Number,
  createdAt: Schema.DateFromString,
  updatedAt: Schema.DateFromString,
})
export type Agent = typeof Agent.Type

export const CreateAgentRequest = Schema.Struct({
  name: Schema.String,
  role: Schema.String,
  providerId: ProviderId,
  model: Schema.optional(Schema.String),
  systemPrompt: Schema.optional(Schema.String),
  allowedTools: Schema.optional(Schema.Array(Schema.String)),
  maxBudgetUsd: Schema.optional(Schema.Number),
  maxSteps: Schema.optional(Schema.Number),
})
export type CreateAgentRequest = typeof CreateAgentRequest.Type

export const UpdateAgentRequest = Schema.Struct({
  name: Schema.optional(Schema.String),
  role: Schema.optional(Schema.String),
  providerId: Schema.optional(ProviderId),
  model: Schema.optional(Schema.String),
  systemPrompt: Schema.optional(Schema.String),
  allowedTools: Schema.optional(Schema.Array(Schema.String)),
  maxBudgetUsd: Schema.optional(Schema.Number),
  maxSteps: Schema.optional(Schema.Number),
})
export type UpdateAgentRequest = typeof UpdateAgentRequest.Type

export const AgentAssignmentId = Schema.String.pipe(Schema.brand("AgentAssignmentId"))
export type AgentAssignmentId = typeof AgentAssignmentId.Type

export const AgentStatus = Schema.Literal("idle", "working", "completed", "failed")
export type AgentStatus = typeof AgentStatus.Type

export const AgentAssignment = Schema.Struct({
  id: AgentAssignmentId,
  taskId: TaskId,
  agentId: AgentId,
  status: AgentStatus,
  output: Schema.String,
  logs: Schema.Array(Schema.String),
  assignedAt: Schema.DateFromString,
  updatedAt: Schema.DateFromString,
})
export type AgentAssignment = typeof AgentAssignment.Type

export const AssignAgentRequest = Schema.Struct({
  taskId: TaskId,
  agentId: AgentId,
})
export type AssignAgentRequest = typeof AssignAgentRequest.Type

export const UpdateAgentAssignmentRequest = Schema.Struct({
  status: Schema.optional(AgentStatus),
  output: Schema.optional(Schema.String),
  logs: Schema.optional(Schema.Array(Schema.String)),
})
export type UpdateAgentAssignmentRequest = typeof UpdateAgentAssignmentRequest.Type
