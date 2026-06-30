// Generic, task-agnostic seed: a company, a small generalist Codex team
// (orchestrator + researcher + writer + operator), and ONE high-level goal
// assigned to the orchestrator. The goal is whatever you pass — this harness is
// NOT Shopify-specific. Re-run friendly (fresh DB each run).
//
// Env: DB_PATH (required), GOAL, COMPANY_NAME, COMPANY_SLUG (all optional).
import { openDatabase } from "../../apps/backend/src/db/schema.js"
import { buildRepos } from "../../apps/backend/src/services/Repos.js"

const GOAL =
  process.env.GOAL ??
  "Create a concise competitive brief comparing the top 3 note-taking apps (Notion, Obsidian, Apple Notes): positioning, pricing, key strengths and weaknesses, and a one-paragraph recommendation. Deliver a single markdown brief. Keep the plan to 2–3 sub-tasks."
const COMPANY_NAME = process.env.COMPANY_NAME ?? "Northwind Labs"
const COMPANY_SLUG = process.env.COMPANY_SLUG ?? "northwind"

const db = openDatabase(process.env.DB_PATH!)
const r = buildRepos(db)

const c = r.companies.create({ name: COMPANY_NAME, slug: COMPANY_SLUG, mission: null })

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

const ceo = mk(
  "Ada",
  "Founder / Orchestrator",
  "You are the founder. You decompose any objective into a plan and delegate to your team; you do not do the implementation work yourself."
)
mk("Bo", "Researcher", "You research topics, gather facts and sources, and write concise findings.")
mk("Cleo", "Writer / Producer", "You turn findings and briefs into clear, well-structured written deliverables.")
mk(
  "Dov",
  "Operator",
  "You operate tools and a real web browser to accomplish hands-on tasks; never invent results — get them from the live source."
)

const issue = r.issues.create({
  companyId: c.id,
  title: GOAL.length > 80 ? GOAL.slice(0, 77) + "…" : GOAL,
  status: "todo",
  assigneeIds: [ceo.id],
  description:
    GOAL +
    "\n\nDo intake first: figure out what you can do autonomously vs. the minimum you need from the human. " +
    "Model anything you need from the human as its own sub-task. Decide the deliverables the human expects, then propose the plan.",
})

db.close()
console.log(JSON.stringify({ companyId: c.id, slug: c.slug, ceoId: ceo.id, issueId: issue.id }))
