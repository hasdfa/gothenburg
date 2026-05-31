import type { Mesa } from "./mesa.js"
import { isMesaApiError, MesaApiError } from "./errors.js"
import { SIGNATURE_HEADER } from "./engine.js"

const json = (status: number, value: unknown) =>
  new Response(JSON.stringify(value), {
    status,
    headers: {
      "content-type": "application/json",
    },
  })

const notFound = () => json(404, { error: { code: "NOT_FOUND", message: "Route not found." } })

const parseBody = async (request: Request) => {
  if (request.method === "GET" || request.method === "DELETE") {
    return undefined
  }

  const text = await request.text()
  return text ? JSON.parse(text) : undefined
}

const normalizePathname = (request: Request) => new URL(request.url).pathname.replace(/\/+$/, "") || "/"

const getToken = (request: Request) => {
  const auth = request.headers.get("authorization")
  if (!auth?.startsWith("Bearer ")) {
    throw new MesaApiError(401, "UNAUTHORIZED", "Missing Bearer token.")
  }

  return auth.slice("Bearer ".length)
}

export const createMesaHttpHandler = (mesa: Mesa) => async (request: Request): Promise<Response> => {
  const url = new URL(request.url)
  const pathname = normalizePathname(request)
  const segments = pathname === "/" ? [] : pathname.slice(1).split("/")

  try {
    if (pathname === "/health" && request.method === "GET") {
      return json(200, { status: "ok" })
    }

    if (pathname === "/api/app" && request.method === "GET") {
      return json(200, {
        name: "Gothenburg",
        version: "0.1.0",
        mode: "mesa",
        frontendUrl: "http://localhost:5900",
        backendUrl: "http://localhost:3001",
      })
    }

    if (pathname === "/whoami" && request.method === "GET") {
      const org = await mesa.resolveOrg()
      const caller = await mesa.authenticate(org, getToken(request))
      return json(200, await (await mesa.engine()).whoami(caller))
    }

    if (segments.length === 1 && request.method === "GET") {
      const [org] = segments
      const caller = await mesa.authenticate(org, getToken(request))
      return json(200, await (await mesa.engine()).getOrg(caller, org))
    }

    if (segments.length >= 2) {
      const [org, second, third, fourth] = segments
      const caller = await mesa.authenticate(org, getToken(request))
      const engine = await mesa.engine()
      const body = await parseBody(request)

      if (second === "api-keys") {
        if (!third) {
          if (request.method === "GET") {
            return json(200, await engine.listApiKeys(caller, org, Object.fromEntries(url.searchParams.entries())))
          }
          if (request.method === "POST") {
            return json(201, await engine.createApiKey(caller, org, body))
          }
        }

        if (third) {
          if (request.method === "DELETE" || request.method === "POST") {
            return json(200, await engine.revokeApiKey(caller, org, third))
          }
          if (request.method === "PATCH") {
            return json(200, await engine.updateApiKey(caller, org, third, body))
          }
        }
      }

      if (second === "webhook-targets") {
        if (!third) {
          if (request.method === "GET") {
            return json(200, await engine.listWebhookTargets(caller, org, Object.fromEntries(url.searchParams.entries())))
          }
          if (request.method === "POST") {
            return json(201, await engine.createWebhookTarget(caller, org, body))
          }
        }

        if (third) {
          if (request.method === "GET") {
            return json(200, await engine.getWebhookTarget(caller, org, third))
          }
          if (request.method === "PATCH") {
            return json(200, await engine.updateWebhookTarget(caller, org, third, body))
          }
          if (request.method === "DELETE") {
            return json(200, await engine.deleteWebhookTarget(caller, org, third))
          }
        }
      }

      if (second === "repos") {
        if (!third) {
          if (request.method === "GET") {
            return json(200, await engine.listRepos(caller, org, Object.fromEntries(url.searchParams.entries())))
          }
          if (request.method === "POST") {
            return json(201, await engine.createRepo(caller, { org, body }))
          }
        }

        if (third === "tags" && (request.method === "PATCH" || request.method === "POST")) {
          return json(200, await engine.bulkUpdateRepoTags(caller, org, body))
        }
      }

      if (segments.length >= 2 && second !== "api-keys" && second !== "repos" && second !== "webhook-targets") {
        const repo = second

        if (!third) {
          if (request.method === "GET") {
            return json(200, await engine.getRepo(caller, org, repo))
          }
          if (request.method === "PATCH") {
            return json(200, await engine.updateRepo(caller, org, repo, body))
          }
          if (request.method === "DELETE") {
            return json(200, await engine.deleteRepo(caller, org, repo))
          }
        }

        if (third === "content" && request.method === "GET") {
          const content = await engine.getContent(caller, {
            org,
            repo,
            ...Object.fromEntries(url.searchParams.entries()),
          })

          if (request.headers.get("accept")?.includes("application/octet-stream")) {
            if (content.type === "dir") {
              throw new MesaApiError(406, "NOT_ACCEPTABLE", "Directories cannot be returned as octet-stream.")
            }

            return new Response(Buffer.from(content.content, "base64"), {
              status: 200,
              headers: {
                "content-type": "application/octet-stream",
              },
            })
          }

          return json(200, content)
        }

        if (third === "bookmarks") {
          if (!fourth) {
            if (request.method === "GET") {
              return json(200, await engine.listBookmarks(caller, org, repo, Object.fromEntries(url.searchParams.entries())))
            }
            if (request.method === "POST") {
              return json(201, await engine.createBookmark(caller, { org, repo, body }))
            }
          }

          if (fourth === "merge" && request.method === "POST") {
            return json(200, await engine.mergeBookmark(caller, org, repo, body))
          }

          if (fourth) {
            if (request.method === "DELETE") {
              return json(200, await engine.deleteBookmark(caller, org, repo, fourth))
            }
            if (request.method === "PATCH") {
              return json(200, await engine.moveBookmark(caller, { org, repo, bookmark: fourth, body }))
            }
          }
        }

        if (third === "changes") {
          if (!fourth) {
            if (request.method === "GET") {
              return json(200, await engine.listChanges(caller, org, repo, Object.fromEntries(url.searchParams.entries())))
            }
            if (request.method === "POST") {
              return json(201, await engine.createChange(caller, { org, repo, body }))
            }
          }

          if (fourth) {
            if (request.method === "GET") {
              return json(200, await engine.getChange(caller, org, repo, fourth))
            }
            if (request.method === "PATCH") {
              return json(200, await engine.patchChange(caller, { org, repo, change_id: fourth, body }))
            }
          }
        }

        if (third === "diff" && request.method === "GET") {
          const query = Object.fromEntries(url.searchParams.entries()) as unknown as {
            base_change_id: string
            head_change_id: string
            conflicts?: "include" | "only" | "exclude"
          }
          if (request.headers.get("accept")?.includes("text/plain")) {
            return new Response(await engine.getUnifiedDiff(caller, org, repo, query), {
              status: 200,
              headers: {
                "content-type": "text/plain; charset=utf-8",
              },
            })
          }

          return json(200, await engine.getDiff(caller, org, repo, query))
        }
      }
    }

    return notFound()
  } catch (error) {
    if (isMesaApiError(error)) {
      return json(error.status, {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
        },
      })
    }

    if (error instanceof Error && error.name === "MissingWebhookSecretError") {
      return json(400, { error: { code: "MISSING_WEBHOOK_SECRET", message: error.message } })
    }

    if (error instanceof Error && error.name === "MesaWebhookVerificationError") {
      return json(401, { error: { code: "WEBHOOK_VERIFICATION_FAILED", message: error.message } })
    }

    return json(500, {
      error: {
        code: "INTERNAL_ERROR",
        message: error instanceof Error ? error.message : "Unexpected server error.",
      },
    })
  }
}

export { SIGNATURE_HEADER }
