# Data Flow

Current data flow is intentionally simple.

## Health Request

1. Browser requests `/health`
2. Next.js rewrites the request to `http://localhost:3001/health`
3. Backend responds with `{ "status": "ok" }`

## App Metadata Request

1. Browser requests `/api/app`
2. Next.js rewrites the request to `http://localhost:3001/api/app`
3. Backend responds with the shared `AppInfo` shape

This is the baseline path to copy when you add future features.
