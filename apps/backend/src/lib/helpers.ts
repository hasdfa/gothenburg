import { Effect, Data } from "effect"
import { HttpServerRequest, HttpServerResponse } from "@effect/platform"
import { Schema } from "effect"

export class NotFoundError extends Data.TaggedError("NotFoundError")<{
  readonly entity: string
  readonly id: string
}> {}

export class ParseError extends Data.TaggedError("ParseError")<{
  readonly message: string
}> {}

export function parseJsonBody<A, I>(schema: Schema.Schema<A, I>) {
  return Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest
    const body = yield* request.json.pipe(
      Effect.catchAll(() => Effect.fail(new ParseError({ message: "Invalid JSON body" })))
    )
    return yield* Schema.decodeUnknown(schema)(body).pipe(
      Effect.catchAll((e) => Effect.fail(new ParseError({ message: `Validation error: ${e}` })))
    )
  })
}

export const catchNotFound = (effect: Effect.Effect<any, any, any>) =>
  Effect.catchAll(effect, (err: any) => {
    if (err && err._tag === "NotFoundError") {
      return Effect.succeed(
        HttpServerResponse.unsafeJson({ error: `${err.entity} not found: ${err.id}` }, { status: 404 })
      )
    }
    return Effect.fail(err)
  })

export const catchParseError = (effect: Effect.Effect<any, any, any>) =>
  Effect.catchAll(effect, (err: any) => {
    if (err && err._tag === "ParseError") {
      return Effect.succeed(
        HttpServerResponse.unsafeJson({ error: err.message }, { status: 400 })
      )
    }
    return Effect.fail(err)
  })
