export type ProductCapability = {
  id: string
  title: string
  sourceUrl: string
  scope: "sdk" | "api" | "fs" | "auth" | "webhook" | "advisory" | "out-of-scope"
  weight: number
  inScope: boolean
  advisory?: boolean
  summary: string
}

export const productCapabilities = [
  {
    id: "sdk-default-org-workflow",
    title: "SDK default-org repo, change, and bookmark workflow",
    sourceUrl: "https://docs.mesa.dev/content/getting-started/introduction",
    scope: "sdk",
    weight: 10,
    inScope: true,
    summary: "The TypeScript SDK should let callers create repos, write changes with base64 content, and move bookmarks without repeating the org.",
  },
  {
    id: "versioned-storage-change-builder",
    title: "Versioned storage with content, modes, and tag workflows",
    sourceUrl: "https://docs.mesa.dev/content/getting-started/introduction",
    scope: "api",
    weight: 20,
    inScope: true,
    summary: "Mesa should act as a programmable storage layer for repo content, metadata, and versioned changes.",
  },
  {
    id: "versioned-storage-conflicts-and-diffs",
    title: "Conflict-aware merge, diff, and resolution flow",
    sourceUrl: "https://docs.mesa.dev/api-reference/change/get-diff.md",
    scope: "api",
    weight: 10,
    inScope: true,
    summary: "Conflicts should surface in dedicated diff structures and be resolved through change resolutions rather than plain file writes.",
  },
  {
    id: "http-content-json-and-octet-stream",
    title: "HTTP content responses for JSON and octet-stream",
    sourceUrl: "https://docs.mesa.dev/api-reference/content/get-content.md",
    scope: "api",
    weight: 10,
    inScope: true,
    summary: "Content reads should support JSON directory/file responses and raw bytes for files, while rejecting raw directory reads.",
  },
  {
    id: "auth-scoped-keys",
    title: "Scoped API keys, expiration, revocation, and permission checks",
    sourceUrl: "https://docs.mesa.dev/content/getting-started/auth-and-permissions",
    scope: "auth",
    weight: 15,
    inScope: true,
    summary: "API keys should enforce scope, repository restrictions, expiration, and revocation consistently across the HTTP API.",
  },
  {
    id: "webhooks-signed-delivery-and-receive",
    title: "Signed webhook delivery and inbound verification",
    sourceUrl: "https://docs.mesa.dev/content/getting-started/webhooks",
    scope: "webhook",
    weight: 10,
    inScope: true,
    summary: "Mesa should sign outbound deliveries, verify inbound signatures, and treat failed deliveries as non-fatal.",
  },
  {
    id: "filesystem-canonical-paths-and-bash",
    title: "App-level filesystem with canonical org-prefixed paths and bash",
    sourceUrl: "https://docs.mesa.dev/content/virtual-filesystem/application-level",
    scope: "fs",
    weight: 15,
    inScope: true,
    summary: "Mounted repos should appear under /<org>/<repo>, support bash with that cwd, and persist edits back into Mesa changes.",
  },
  {
    id: "filesystem-readonly-and-explicit-scope",
    title: "Read-only mounts and explicit repo scoping",
    sourceUrl: "https://docs.mesa.dev/content/virtual-filesystem/application-level",
    scope: "fs",
    weight: 10,
    inScope: true,
    summary: "Filesystem mounts should expose only the requested repos and reject writes when mounted read-only.",
  },
  {
    id: "route-contract-catalog",
    title: "Curated route catalog parity for the supported Mesa surface",
    sourceUrl: "https://docs.mesa.dev/openapi.json",
    scope: "advisory",
    weight: 0,
    inScope: false,
    advisory: true,
    summary: "Exact HTTP method and path parity is tracked separately from workflow scoring.",
  },
  {
    id: "cli-parity",
    title: "Mesa CLI parity",
    sourceUrl: "https://docs.mesa.dev/content/reference/mesa-cli.md",
    scope: "out-of-scope",
    weight: 0,
    inScope: false,
    summary: "CLI behavior is outside packages/mesa runtime scope.",
  },
  {
    id: "fuse-parity",
    title: "OS-level virtualization parity",
    sourceUrl: "https://docs.mesa.dev/content/virtual-filesystem/os-level",
    scope: "out-of-scope",
    weight: 0,
    inScope: false,
    summary: "The FUSE-based filesystem is outside this package's app-level implementation scope.",
  },
  {
    id: "git-server-parity",
    title: "Git-over-HTTPS parity",
    sourceUrl: "https://docs.mesa.dev/content/reference/git-server",
    scope: "out-of-scope",
    weight: 0,
    inScope: false,
    summary: "Git wire-protocol compatibility is tracked separately from the SDK and embedded HTTP surface.",
  },
] as const satisfies ProductCapability[]

export const inScopeProductCapabilities = productCapabilities.filter((capability) => capability.inScope)

export const productCapabilityById = new Map(productCapabilities.map((capability) => [capability.id, capability]))
