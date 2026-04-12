import { Schema } from "effect"
import { TeamId } from "./team"

export const ProjectId = Schema.String.pipe(Schema.brand("ProjectId"))
export type ProjectId = typeof ProjectId.Type

export const ProjectStatus = Schema.Literal("active", "archived")
export type ProjectStatus = typeof ProjectStatus.Type

export const Project = Schema.Struct({
  id: ProjectId,
  teamId: TeamId,
  name: Schema.String,
  description: Schema.String,
  status: ProjectStatus,
  createdAt: Schema.DateFromString,
  updatedAt: Schema.DateFromString,
})
export type Project = typeof Project.Type

export const CreateProjectRequest = Schema.Struct({
  teamId: TeamId,
  name: Schema.String,
  description: Schema.optional(Schema.String),
})
export type CreateProjectRequest = typeof CreateProjectRequest.Type

export const UpdateProjectRequest = Schema.Struct({
  name: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  status: Schema.optional(ProjectStatus),
})
export type UpdateProjectRequest = typeof UpdateProjectRequest.Type
