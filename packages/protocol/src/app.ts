import { Schema } from "effect"

export const HealthResponse = Schema.Struct({
  status: Schema.Literal("ok"),
})
export type HealthResponse = typeof HealthResponse.Type

export const AppInfo = Schema.Struct({
  name: Schema.String,
  version: Schema.String,
  mode: Schema.Literal("boilerplate", "mesa"),
  frontendUrl: Schema.String,
  backendUrl: Schema.String,
})
export type AppInfo = typeof AppInfo.Type
