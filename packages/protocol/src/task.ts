import { Schema } from "effect"
import { MilestoneId } from "./milestone"

export const TaskId = Schema.String.pipe(Schema.brand("TaskId"))
export type TaskId = typeof TaskId.Type

export const TaskStatus = Schema.Literal("backlog", "todo", "in_progress", "in_review", "done", "cancelled")
export type TaskStatus = typeof TaskStatus.Type

export const TaskPriority = Schema.Literal("urgent", "high", "medium", "low", "none")
export type TaskPriority = typeof TaskPriority.Type

export const Task = Schema.Struct({
  id: TaskId,
  milestoneId: MilestoneId,
  title: Schema.String,
  description: Schema.String,
  status: TaskStatus,
  priority: TaskPriority,
  createdAt: Schema.DateFromString,
  updatedAt: Schema.DateFromString,
})
export type Task = typeof Task.Type

export const CreateTaskRequest = Schema.Struct({
  milestoneId: MilestoneId,
  title: Schema.String,
  description: Schema.optional(Schema.String),
  status: Schema.optional(TaskStatus),
  priority: Schema.optional(TaskPriority),
})
export type CreateTaskRequest = typeof CreateTaskRequest.Type

export const UpdateTaskRequest = Schema.Struct({
  title: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  status: Schema.optional(TaskStatus),
  priority: Schema.optional(TaskPriority),
})
export type UpdateTaskRequest = typeof UpdateTaskRequest.Type
