import { Effect, Layer } from "effect"
import { NodeRuntime } from "@effect/platform-node"
import { NodeHttpServer } from "@effect/platform-node"
import { HttpRouter, HttpServer, HttpServerResponse } from "@effect/platform"
import { createServer } from "node:http"
import { API } from "@gothenburg/protocol"

import { teamRoutes } from "./routes/teamRoutes.js"
import { projectRoutes } from "./routes/projectRoutes.js"
import { milestoneRoutes } from "./routes/milestoneRoutes.js"
import { taskRoutes } from "./routes/taskRoutes.js"
import { agentRoutes } from "./routes/agentRoutes.js"
import { providerRoutes } from "./routes/providerRoutes.js"
import { sessionRoutes } from "./routes/sessionRoutes.js"
import { TeamServiceLive } from "./services/TeamService.js"
import { ProjectServiceLive } from "./services/ProjectService.js"
import { MilestoneServiceLive } from "./services/MilestoneService.js"
import { TaskServiceLive } from "./services/TaskService.js"
import { AgentServiceLive } from "./services/AgentService.js"
import { ProviderServiceLive } from "./services/ProviderService.js"
import { SessionServiceLive } from "./services/SessionService.js"
import { SessionEventBusLive } from "./services/SessionEventBus.js"
import { AgentExecutorLive } from "./services/AgentExecutor.js"

// ── Routes ──────────────────────────────────────────────────────

const router = HttpRouter.empty.pipe(
  HttpRouter.get(
    "/health",
    Effect.succeed(HttpServerResponse.unsafeJson({ status: "ok" })),
  ),
  HttpRouter.get(
    API.users.list.path,
    Effect.succeed(
      HttpServerResponse.unsafeJson([
        { id: "1", name: "Alice", email: "alice@example.com", createdAt: new Date().toISOString() },
        { id: "2", name: "Bob", email: "bob@example.com", createdAt: new Date().toISOString() },
      ]),
    ),
  ),
  teamRoutes,
  projectRoutes,
  milestoneRoutes,
  taskRoutes,
  providerRoutes,
  agentRoutes,
  sessionRoutes,
)

// ── Server ──────────────────────────────────────────────────────

const port = 3001

const ServerLive = NodeHttpServer.layer(
  () => createServer(),
  { port },
)

// Session + execution layers
const SessionBaseLayers = Layer.mergeAll(SessionServiceLive, SessionEventBusLive)
const AgentExecutorLayer = AgentExecutorLive.pipe(Layer.provide(SessionBaseLayers))
const AllSessionLayers = Layer.mergeAll(SessionBaseLayers, AgentExecutorLayer)

const app = router.pipe(
  HttpServer.serve(),
  Layer.provide(ServerLive),
  Layer.provide(TeamServiceLive),
  Layer.provide(ProjectServiceLive),
  Layer.provide(MilestoneServiceLive),
  Layer.provide(TaskServiceLive),
  Layer.provide(AgentServiceLive),
  Layer.provide(ProviderServiceLive),
  Layer.provide(AllSessionLayers),
)

NodeRuntime.runMain(
  Layer.launch(app).pipe(
    Effect.tap(() => Effect.log(`Backend running on http://localhost:${port}`)),
  ),
)
