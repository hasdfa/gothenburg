# Mesa REST type layer

This directory holds the local type representation of the Mesa REST API as
exposed by `@gothenburg/mesa`. It mirrors the routes, query parameters, request
bodies, and response payloads documented in the upstream Mesa OpenAPI schema at
`https://docs.mesa.dev/openapi.json`.

These types are deliberately handwritten rather than imported from
`@mesadev/rest`. The package implements a Mesa-compatible service, so we keep
our own copy here to:

- avoid runtime/build dependencies on `@mesadev/*`,
- keep a stable contract that stays version-locked with this implementation,
- give `Mesa.raw.*` a single source of truth for input/output shapes.

Files:

- `paths.ts` — typed view of the API endpoints (method + path).
- `operations.ts` — request input/output mapping per operation id.
- `schemas.ts` — re-exports of the shared schema types from `../../types.ts`.
- `index.ts` — barrel re-export.
