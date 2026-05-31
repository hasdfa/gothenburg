import { Schema } from "effect"
import * as Either from "effect/Either"
import * as ParseResult from "effect/ParseResult"

/**
 * Decode an unknown JSON body against an Effect Schema. Returns a tagged
 * result so call-sites can short-circuit with sendError on failure.
 *
 * The error message is the human-readable tree from `TreeFormatter`. We force
 * it to a plain string so it survives JSON.stringify cleanly when included in
 * an HTTP error envelope.
 */
export const decodeBody = <A, I>(
  schema: Schema.Schema<A, I, never>,
  body: unknown
): { ok: true; value: A } | { ok: false; message: string } => {
  const result = Schema.decodeUnknownEither(schema)(body)
  if (Either.isLeft(result)) {
    const formatted = ParseResult.TreeFormatter.formatErrorSync(result.left)
    return { ok: false, message: String(formatted) }
  }
  return { ok: true, value: result.right }
}
