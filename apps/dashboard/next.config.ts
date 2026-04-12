import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@gothenburg/protocol"],
  // Prevent Next.js from bundling the native SQLite module used by better-auth
  serverExternalPackages: ["better-sqlite3"],
  async rewrites() {
    return [
      {
        // Proxy all /api/* calls to the backend EXCEPT /api/auth/*
        // which is handled by the Next.js better-auth route handler
        source: "/api/:path((?!auth).*)",
        destination: "http://localhost:3001/api/:path*",
      },
    ]
  },
}

export default nextConfig
