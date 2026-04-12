# Gothenburg Monorepo

pnpm + Nx monorepo with Effect-TS backend, Next.js dashboard, and shared protocol package.

## Structure

```
apps/backend/       → @gothenburg/backend    (Effect-TS, port 3001)
apps/dashboard/     → @gothenburg/dashboard  (Next.js 15, port 5173)
packages/protocol/  → @gothenburg/protocol   (shared schemas & API contract)
```

## Commands

```bash
pnpm install          # Install all deps
pnpm dev              # Run backend + dashboard in parallel (via Nx)
pnpm dev:backend      # Backend only
pnpm dev:dashboard    # Dashboard only
pnpm build            # Build all (protocol → backend/dashboard)
pnpm lint             # Type-check all packages
```

## Tech Stack

- **Runtime**: Node, pnpm workspaces, Nx task orchestration
- **Backend**: Effect-TS, `@effect/platform` + `@effect/platform-node` HTTP server
- **Dashboard**: Next.js 15, React 19, Radix Themes (iris/slate dark), proxies `/api` → backend via rewrites
- **Protocol**: Effect `Schema` for shared types, `API` route contract object

---

## How to Add a New Feature

### 1. Define types in protocol

Add schemas to `packages/protocol/src/index.ts` (or create a new file and re-export from index).

```ts
// packages/protocol/src/index.ts

export const Post = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  body: Schema.String,
})
export type Post = typeof Post.Type

export const CreatePostRequest = Schema.Struct({
  title: Schema.String,
  body: Schema.String,
})
export type CreatePostRequest = typeof CreatePostRequest.Type
```

Add route entries to the `API` contract:

```ts
export const API = {
  // ... existing routes
  posts: {
    list:   { path: "/api/posts",     method: "GET"  as const },
    create: { path: "/api/posts",     method: "POST" as const },
    get:    { path: "/api/posts/:id", method: "GET"  as const },
  },
} as const
```

### 2. Add backend route

Register the route in `apps/backend/src/main.ts` on the router:

```ts
import { API, type Post } from "@gothenburg/protocol"

const router = HttpRouter.empty.pipe(
  // ... existing routes
  HttpRouter.get(
    API.posts.list.path,
    Effect.gen(function* () {
      return HttpServerResponse.json([/* ... */])
    }).pipe(Effect.orDie),
  ),
)
```

### 3. Consume from frontend

Use the shared `API` contract and types in React components:

```tsx
import { API, type Post } from "@gothenburg/protocol"

const posts = await fetch(API.posts.list.path).then(r => r.json())
```

---

## How to Add a New Backend Service (Effect Layer)

Effect services follow the Tag → implementation → Layer pattern.

### 1. Create the service file

```ts
// apps/backend/src/services/PostService.ts
import { Effect, Context, Layer } from "effect"
import type { Post, CreatePostRequest } from "@gothenburg/protocol"

export class PostService extends Context.Tag("PostService")<
  PostService,
  {
    readonly list: Effect.Effect<Post[]>
    readonly create: (req: CreatePostRequest) => Effect.Effect<Post>
  }
>() {}

export const PostServiceLive = Layer.succeed(PostService, {
  list: Effect.succeed([]),
  create: (req) =>
    Effect.succeed({ id: crypto.randomUUID(), ...req }),
})
```

### 2. Use in routes

```ts
HttpRouter.get(
  API.posts.list.path,
  Effect.gen(function* () {
    const svc = yield* PostService
    const posts = yield* svc.list
    return HttpServerResponse.json(posts)
  }),
),
```

### 3. Provide the layer

Wire `PostServiceLive` into the server's layer composition.

---

## How to Add a New Protocol Sub-module

For larger domains, split protocol into multiple files:

```
packages/protocol/src/
  index.ts          ← re-exports everything
  user.ts           ← User schemas
  post.ts           ← Post schemas
  api.ts            ← API route contract
```

Re-export from `index.ts`:

```ts
export * from "./user"
export * from "./post"
export * from "./api"
```

Both backend and frontend import from `@gothenburg/protocol` — no path changes needed.

---

## Dashboard Routing — Next.js 15 App Router

We use [Next.js 15](https://nextjs.org/) with the App Router.

### File layout

```
apps/dashboard/src/
  app/
    layout.tsx                              ← Root layout: Theme, Sidebar, main content shell
    page.tsx                                ← "/" home page
    globals.css                             ← Dark theme CSS overrides
    settings/
      page.tsx                              ← /settings
    teams/
      [teamId]/
        layout.tsx                          ← Team context
        projects/
          [projectId]/
            page.tsx                        ← Task list/board view (main view)
            tasks/
              [taskId]/
                page.tsx                    ← Full-page task detail
  components/
    layout/Sidebar.tsx                      ← Sidebar navigation (client component)
    tasks/                                  ← Task UI components (list, board, detail, create)
    agents/                                 ← Agent UI components
    shared/                                 ← Reusable components (KanbanColumn, EmptyState)
  hooks/                                    ← SWR data hooks (use-teams, use-projects, use-tasks, use-agents)
  lib/
    api.ts                                  ← Fetch helpers (fetcher, apiPost, apiPatch, apiDelete)
    constants.ts                            ← Shared status/priority constants
```

### How to add a new page

1. Create a page file in the appropriate route directory:

```tsx
// apps/dashboard/src/app/settings/page.tsx
import { Container, Heading } from "@radix-ui/themes"

export default function SettingsPage() {
  return (
    <Container size="2" py="8">
      <Heading size="7" mb="5">Settings</Heading>
    </Container>
  )
}
```

Pages are automatically routed by directory structure. No manual route registration needed.

2. Add a nav link in `Sidebar.tsx` using `<Link>` from `next/link`.

### Dynamic routes

For routes with params (e.g. `/teams/[teamId]`), use `useParams` from `next/navigation`:

```tsx
"use client"
import { useParams } from "next/navigation"

export default function ProjectPage() {
  const params = useParams<{ teamId: string; projectId: string }>()
  // ...
}
```

### Rules

- **Root layout** (`app/layout.tsx`) renders `<Sidebar />` once — all pages inherit it
- **Use `"use client"` directive** on pages/components that use hooks or browser APIs
- **Use `<Link>` from `next/link`** for navigation — never raw `<a>` tags
- **Use `useParams`/`useRouter`** from `next/navigation` for routing
- **Pages export `default function`** — this is required by Next.js App Router

---

## Dashboard UI — Radix Themes

We use [Radix Themes](https://www.radix-ui.com/themes) as the component library.

### Theme config

The global `<Theme>` wrapper lives in `apps/dashboard/src/app/layout.tsx`:

```tsx
import { Theme } from "@radix-ui/themes"
import "@radix-ui/themes/styles.css"

<Theme appearance="dark" accentColor="iris" grayColor="slate" radius="medium" scaling="100%">
  {children}
</Theme>
```

- **Appearance**: `dark` — dark-mode-first, Linear-like aesthetic
- **Accent color**: `iris` — purple-blue for primary actions, focus rings
- **Gray color**: `slate` — cool gray for text, borders, backgrounds
- **Scaling**: `100%` — default sizing

### Using components

Always import layout and UI primitives from `@radix-ui/themes` — never write raw HTML/CSS for standard UI elements:

```tsx
import { Box, Container, Flex, Card, Text, Heading, Button, Spinner } from "@radix-ui/themes"
```

Common patterns:

```tsx
// Page layout
<Container size="2" py="8">

// Spacing & layout
<Flex direction="column" gap="3">
<Box p="4">

// Typography
<Heading size="7" mb="5">Title</Heading>
<Text color="gray" size="2">Subtitle</Text>

// Cards
<Card>
  <Flex justify="between" align="center">...</Flex>
</Card>
```

### Rules

- **Never use inline `style=` for layout** — use Radix `Box`/`Flex`/`Grid` with spacing props (`p`, `m`, `gap`, etc.)
- **Never set `fontFamily` manually** — Radix Themes handles typography
- **Use semantic color props** (`color="gray"`, `color="red"`) instead of hex/rgb values
- **Use size scale props** (`size="2"`, `size="7"`) instead of px values

---

## Documentation

Detailed docs live in `docs/`:

- [`docs/architecture.md`](docs/architecture.md) — System diagram, package graph, tech choices, monorepo config, design decisions
- [`docs/protocol.md`](docs/protocol.md) — All Effect Schemas, branded ID types, API contract object
- [`docs/backend.md`](docs/backend.md) — Server bootstrap, Effect services & layers, route handler pattern, helpers
- [`docs/dashboard.md`](docs/dashboard.md) — Pages, components, SWR hooks, lib utilities, Radix Themes styling
- [`docs/api-reference.md`](docs/api-reference.md) — Every endpoint: request/response format, status codes, error shapes
- [`docs/data-flow.md`](docs/data-flow.md) — Read/write/create/delete traces, optimistic updates, SWR cache keys

---

## Conventions

- All shared types go in `@gothenburg/protocol` — never duplicate types across apps
- Use Effect `Schema` for all data shapes (enables runtime validation + type inference)
- API routes use the `API` contract object — never hardcode URL strings in apps
- Backend services use Effect `Context.Tag` + `Layer` pattern
- Dashboard proxies `/api/*` to backend via Next.js rewrites — no CORS needed in dev
- SWR for data fetching — hooks in `apps/dashboard/src/hooks/`
- Shared constants (statuses, priorities) in `apps/dashboard/src/lib/constants.ts`
