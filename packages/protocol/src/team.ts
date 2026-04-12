import { Schema } from "effect"

export const TeamId = Schema.String.pipe(Schema.brand("TeamId"))
export type TeamId = typeof TeamId.Type

export const Team = Schema.Struct({
  id: TeamId,
  name: Schema.String,
  description: Schema.String,
  createdAt: Schema.DateFromString,
  updatedAt: Schema.DateFromString,
})
export type Team = typeof Team.Type

export const CreateTeamRequest = Schema.Struct({
  name: Schema.String,
  description: Schema.optional(Schema.String),
})
export type CreateTeamRequest = typeof CreateTeamRequest.Type

export const UpdateTeamRequest = Schema.Struct({
  name: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
})
export type UpdateTeamRequest = typeof UpdateTeamRequest.Type
