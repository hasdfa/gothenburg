import { Effect, Context, Layer } from "effect"
import type {
  Provider,
  CreateProviderRequest,
  UpdateProviderRequest,
} from "@gothenburg/protocol"
import { NotFoundError } from "../lib/helpers.js"

export class ProviderService extends Context.Tag("ProviderService")<
  ProviderService,
  {
    readonly list: Effect.Effect<Provider[]>
    readonly getById: (id: string) => Effect.Effect<Provider, NotFoundError>
    readonly getDefault: Effect.Effect<Provider, NotFoundError>
    readonly create: (req: CreateProviderRequest) => Effect.Effect<Provider>
    readonly update: (id: string, req: UpdateProviderRequest) => Effect.Effect<Provider, NotFoundError>
    readonly remove: (id: string) => Effect.Effect<void, NotFoundError>
  }
>() {}

export const ProviderServiceLive = Layer.succeed(ProviderService, (() => {
  const store = new Map<string, Provider>()

  return {
    list: Effect.sync(() => Array.from(store.values())),

    getById: (id: string) =>
      Effect.sync(() => store.get(id)).pipe(
        Effect.flatMap((item) =>
          item ? Effect.succeed(item) : Effect.fail(new NotFoundError({ entity: "Provider", id }))
        )
      ),

    getDefault: Effect.sync(() =>
      Array.from(store.values()).find((p) => p.isDefault)
    ).pipe(
      Effect.flatMap((item) =>
        item
          ? Effect.succeed(item)
          : Effect.fail(new NotFoundError({ entity: "Provider", id: "default" }))
      )
    ),

    create: (req: CreateProviderRequest) =>
      Effect.sync(() => {
        const now = new Date()
        const shouldBeDefault = req.isDefault ?? store.size === 0
        // If this is becoming default, clear other defaults
        if (shouldBeDefault) {
          for (const [id, p] of store) {
            if (p.isDefault) store.set(id, { ...p, isDefault: false, updatedAt: now })
          }
        }
        const provider: Provider = {
          id: crypto.randomUUID() as any,
          name: req.name,
          type: req.type,
          isDefault: shouldBeDefault,
          config: req.config,
          createdAt: now,
          updatedAt: now,
        }
        store.set(provider.id, provider)
        return provider
      }),

    update: (id: string, req: UpdateProviderRequest) =>
      Effect.gen(function* () {
        const existing = store.get(id)
        if (!existing) return yield* Effect.fail(new NotFoundError({ entity: "Provider", id }))
        const now = new Date()
        // If setting as default, unset other defaults
        if (req.isDefault) {
          for (const [pid, p] of store) {
            if (pid !== id && p.isDefault) store.set(pid, { ...p, isDefault: false, updatedAt: now })
          }
        }
        const updated: Provider = {
          ...existing,
          ...(req.name !== undefined && { name: req.name }),
          ...(req.isDefault !== undefined && { isDefault: req.isDefault }),
          ...(req.config !== undefined && { config: req.config }),
          updatedAt: now,
        }
        store.set(id, updated)
        return updated
      }),

    remove: (id: string) =>
      Effect.gen(function* () {
        if (!store.has(id)) return yield* Effect.fail(new NotFoundError({ entity: "Provider", id }))
        store.delete(id)
      }),
  }
})())
