// Seeds the "launch a Shopify store" scenario from scratch: a company, a small
// Codex team (orchestrator + workers), and one high-level goal issue assigned
// to the orchestrator. Re-run friendly (each run uses a fresh DB).
import { openDatabase } from "../../apps/backend/src/db/schema.js"
import { buildRepos } from "../../apps/backend/src/services/Repos.js"

const db = openDatabase(process.env.DB_PATH!)
const r = buildRepos(db)

const c = r.companies.create({
  name: "Nordic Goods",
  slug: "nordic",
  mission: "Sell premium Scandinavian-design home goods online.",
})

const codex = r.agentConfigurations.create({
  companyId: c.id,
  name: "Codex via ACP",
  registryAgentId: "codex-acp",
  registryVersion: "0.15.0",
  distribution: { npx: { package: "@zed-industries/codex-acp@0.15.0" } },
  envOverrides: {},
  argsOverrides: [],
})

const mk = (name: string, role: string, rolePrompt: string) =>
  r.agents.create({ companyId: c.id, name, role, rolePrompt, agentConfigurationId: codex.id })

// Orchestrator + a few specialists the orchestrator can delegate to.
const ceo = mk(
  "Astrid",
  "Founder / Orchestrator",
  "You are the founder. You decompose objectives into a plan and delegate to your team; you do not do the implementation work yourself."
)
mk(
  "Bjorn",
  "Market Researcher",
  "You research markets, niches, competitors and demand, and write concise findings."
)
mk(
  "Freya",
  "Store Builder",
  "You operate a real web browser to register accounts and build/configure the Shopify store. Use your browser tools for live actions; never invent credentials."
)
mk(
  "Lars",
  "Growth Marketer",
  "You design the brand, storefront copy, ad strategy and creatives."
)

const issue = r.issues.create({
  companyId: c.id,
  title: "Launch a Shopify store selling premium Nordic-design home goods",
  status: "todo",
  assigneeIds: [ceo.id],
  description:
    "Goal: stand up a real, live Shopify store for premium Scandinavian-design home goods, end to end. " +
    "Do intake first: figure out what you can do autonomously vs. the minimum you need from the human " +
    "(Shopify account/login, payment method for any real spend, brand decisions). Model anything you " +
    "need from the human as its own sub-task on the board. Decide the deliverables the human expects, " +
    "then propose the plan.",
})

db.close()
console.log(JSON.stringify({ companyId: c.id, slug: c.slug, ceoId: ceo.id, issueId: issue.id }))
