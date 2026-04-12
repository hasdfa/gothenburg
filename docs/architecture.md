# Architecture Overview

Gothenburg is a project management platform built as a **pnpm + Nx monorepo** with three packages:

```
gothenburg/
  apps/
    backend/        @gothenburg/backend     Effect-TS HTTP API (port 3001)
    dashboard/      @gothenburg/dashboard   Next.js 15 frontend  (port 5900)
  packages/
    protocol/       @gothenburg/protocol    Shared schemas & API contract
```

## System Diagram

```
 Browser (Next.js 15 App Router)
   |
   |  fetch("/api/...")
   v
 Next.js Rewrites
   /api/:path* --> http://localhost:3001/api/:path*
   |
   v
 Effect-TS HTTP Server (port 3001)
   |
   v
 In-memory service layers (Team, Project, Task, Agent)
```

All HTTP traffic from the dashboard is proxied through Next.js rewrites, so no CORS configuration is needed during development.

## Package Dependency Graph

```
@gothenburg/protocol   (no internal deps)
       ^         ^
       |         |
  backend    dashboard
```

`protocol` is the single source of truth for every data shape and API route path. Both apps import from `@gothenburg/protocol` and never duplicate types.

## Technology Choices

| Concern | Technology |
|---|---|
| Monorepo orchestration | pnpm workspaces + Nx |
| Type system | TypeScript 5.7, strict mode, ES2022 target |
| Backend runtime | Effect-TS (`effect`, `@effect/platform`, `@effect/platform-node`) |
| Frontend framework | Next.js 15 (App Router), React 19 |
| Component library | Radix Themes (dark, iris accent, slate gray) |
| Data fetching | SWR with optimistic mutations |
| Drag & drop | @dnd-kit/core + @dnd-kit/sortable |
| Icons | lucide-react |
| Schema validation | Effect `Schema` (shared between backend & frontend) |
| Storage | In-memory Maps (no database) |

## Monorepo Configuration

### Nx (`nx.json`)

- `build` targets depend on upstream builds (`^build`) and are cached.
- `dev` targets are not cached.
- `lint` targets are cached.

### TypeScript (`tsconfig.base.json`)

All packages extend a shared base config with:

- `strict: true`
- `target: "ES2022"`, `module: "ESNext"`
- `moduleResolution: "Bundler"`
- Path alias `@gothenburg/protocol` pointing to protocol source

### pnpm (`pnpm-workspace.yaml`)

Workspaces: `apps/*`, `packages/*`.

## Key Design Decisions

1. **Protocol-first** -- Every data type and API path lives in `@gothenburg/protocol`. Adding a feature starts there.
2. **Effect-TS on the backend** -- Services use the `Context.Tag` + `Layer` pattern for dependency injection with explicit, typed error handling.
3. **In-memory storage** -- All data lives in `Map` instances inside service layers. Data is volatile (lost on restart). This is intentional for rapid prototyping; a persistence layer can be swapped in at the `Layer` level.
4. **SWR with optimistic UI** -- The dashboard updates the local cache immediately on mutations and reverts on server error, keeping the UI responsive.
5. **Radix Themes, not custom CSS** -- Layout, spacing, and typography use Radix component props (`size`, `gap`, `p`, etc.) rather than custom stylesheets.
