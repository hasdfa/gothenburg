# Architecture

Gothenburg is now a minimal starter monorepo.

## Packages

- `apps/backend`: Effect-based HTTP server
- `apps/dashboard`: Next.js App Router frontend
- `packages/protocol`: shared API contract and Effect schemas

## Runtime Flow

1. The backend runs on `http://localhost:3001`
2. The dashboard runs on `http://localhost:5900`
3. The dashboard rewrites `/api/*` and `/health` requests to the backend
4. Shared route paths and response shapes come from `@gothenburg/protocol`

## Design Goal

The repository is meant to be a clean foundation:

- no product-specific domain model
- no agent runtime package
- no auth or workflow logic
- only enough structure to add new features safely
