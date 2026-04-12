import { Effect } from "effect"
import { HttpRouter, HttpServerResponse } from "@effect/platform"
import {
  API,
  CreateProviderRequest,
  UpdateProviderRequest,
} from "@gothenburg/protocol"
import type { Provider } from "@gothenburg/protocol"
import { ProviderService } from "../services/ProviderService.js"
import { parseJsonBody, catchNotFound, catchParseError } from "../lib/helpers.js"

/** Mask apiKey in provider config before sending to frontend */
function maskKeys(provider: Provider): Provider {
  const config = { ...provider.config }
  if ("apiKey" in config && config.apiKey) {
    const key = config.apiKey as string
    const last4 = key.slice(-4)
    ;(config as Record<string, unknown>).apiKey = `••••${last4}`
  }
  return { ...provider, config: config as Provider["config"] }
}

export const providerRoutes = <E, R>(router: HttpRouter.HttpRouter<E, R>) =>
  router.pipe(
    HttpRouter.get(
      API.providers.list.path,
      Effect.gen(function* () {
        const svc = yield* ProviderService
        const providers = yield* svc.list
        return HttpServerResponse.unsafeJson(providers.map(maskKeys))
      }),
    ),

    // Register getDefault BEFORE get to prevent ":id" matching "default"
    HttpRouter.get(
      API.providers.getDefault.path,
      Effect.gen(function* () {
        const svc = yield* ProviderService
        const provider = yield* svc.getDefault
        return HttpServerResponse.unsafeJson(maskKeys(provider))
      }).pipe(catchNotFound),
    ),

    HttpRouter.post(
      API.providers.create.path,
      Effect.gen(function* () {
        const svc = yield* ProviderService
        const body = yield* parseJsonBody(CreateProviderRequest)
        const provider = yield* svc.create(body)
        return HttpServerResponse.unsafeJson(maskKeys(provider), { status: 201 })
      }).pipe(catchParseError, Effect.orDie),
    ),

    HttpRouter.get(
      API.providers.get.path,
      Effect.gen(function* () {
        const svc = yield* ProviderService
        const p = yield* HttpRouter.params
        const provider = yield* svc.getById(p.id!)
        return HttpServerResponse.unsafeJson(maskKeys(provider))
      }).pipe(catchNotFound),
    ),

    HttpRouter.patch(
      API.providers.update.path,
      Effect.gen(function* () {
        const svc = yield* ProviderService
        const p = yield* HttpRouter.params
        const body = yield* parseJsonBody(UpdateProviderRequest)
        const provider = yield* svc.update(p.id!, body)
        return HttpServerResponse.unsafeJson(maskKeys(provider))
      }).pipe(catchNotFound, catchParseError, Effect.orDie),
    ),

    HttpRouter.del(
      API.providers.delete.path,
      Effect.gen(function* () {
        const svc = yield* ProviderService
        const p = yield* HttpRouter.params
        yield* svc.remove(p.id!)
        return HttpServerResponse.empty({ status: 204 })
      }).pipe(catchNotFound),
    ),
  )
