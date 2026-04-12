import { Schema } from "effect"
import { ProjectId } from "./project"

export const MilestoneId = Schema.String.pipe(Schema.brand("MilestoneId"))
export type MilestoneId = typeof MilestoneId.Type

export const MilestoneStatus = Schema.Literal("planning", "active", "completed", "archived")
export type MilestoneStatus = typeof MilestoneStatus.Type

export const Milestone = Schema.Struct({
  id: MilestoneId,
  projectId: ProjectId,
  name: Schema.String,
  description: Schema.String,
  status: MilestoneStatus,
  createdAt: Schema.DateFromString,
  updatedAt: Schema.DateFromString,
})
export type Milestone = typeof Milestone.Type

export const CreateMilestoneRequest = Schema.Struct({
  projectId: ProjectId,
  name: Schema.String,
  description: Schema.optional(Schema.String),
})
export type CreateMilestoneRequest = typeof CreateMilestoneRequest.Type

export const UpdateMilestoneRequest = Schema.Struct({
  name: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  status: Schema.optional(MilestoneStatus),
})
export type UpdateMilestoneRequest = typeof UpdateMilestoneRequest.Type
