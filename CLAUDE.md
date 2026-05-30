# Gothenburg Boilerplate

Minimal pnpm + Nx monorepo for building a full-stack app with:

- `apps/backend` for an Effect-based HTTP server
- `apps/dashboard` for a Next.js dashboard
- `packages/protocol` for shared schemas and API contracts

## Current Shape

This repository is intentionally stripped down to boilerplate.

- Backend exposes only `GET /health` and `GET /api/app`
- Dashboard contains a single landing page
- Protocol contains only starter schemas and route definitions
- Business-specific domain logic has been removed

## Structure

```text
apps/backend/       Effect server scaffold on port 3001
apps/dashboard/     Next.js scaffold on port 5900
packages/protocol/  Shared schemas and API contract
```

## Commands

```bash
pnpm install
pnpm dev
pnpm dev:backend
pnpm dev:dashboard
pnpm build
pnpm lint
```

## How To Extend

1. Add shared schemas in `packages/protocol/src/`
2. Export new routes from `packages/protocol/src/api.ts`
3. Implement those routes in `apps/backend/src/main.ts` or split into modules later
4. Consume the shared contract from `apps/dashboard/src/`

Start simple and introduce new modules only when the feature set justifies them.
