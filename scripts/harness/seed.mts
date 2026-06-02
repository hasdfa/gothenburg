// Seeds a clean "browser actuator" smoke scenario: one Codex agent + one issue
// whose task is a real browser action with a checkable result. Re-run friendly
// (each run uses a fresh DB).
import { openDatabase } from "../../apps/backend/src/db/schema.js"
import { buildRepos } from "../../apps/backend/src/services/Repos.js"
const db = openDatabase(process.env.DB_PATH!); const r = buildRepos(db)
const c = r.companies.create({ name: "Harness Co", slug: "HRN", mission: null })
const codex = r.agentConfigurations.create({ companyId: c.id, name: "Codex via ACP", registryAgentId: "codex-acp", registryVersion: "0.15.0",
  distribution: { npx: { package: "@zed-industries/codex-acp@0.15.0" } }, envOverrides: {}, argsOverrides: [] })
const scout = r.agents.create({ companyId: c.id, name: "Scout", role: "Web Operator", rolePrompt: "You operate a real web browser to accomplish tasks.", agentConfigurationId: codex.id })
const issue = r.issues.create({ companyId: c.id, title: "Browser smoke: read example.com", status: "todo", assigneeIds: [scout.id],
  description: "Use your browser tools to accomplish this. Call browser_navigate with url https://example.com, then browser_read to get the page text. Write the page's main H1 heading text to a file named result.txt in your current working directory. Do NOT guess the heading — it must come from the live page via the browser. Then stop." })
db.close()
console.log(JSON.stringify({ companyId: c.id, agentId: scout.id, issueId: issue.id }))
