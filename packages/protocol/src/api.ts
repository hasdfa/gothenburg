export const API = {
  health: { path: "/health", method: "GET" as const },
  app: { path: "/api/app", method: "GET" as const },
} as const

export { MESA_API } from "./mesa"
