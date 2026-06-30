import type { DB } from "../db/schema.js"
import { activityRepo } from "../repos/activity.js"
import { agentConfigurationRepo } from "../repos/agentConfigurations.js"
import { agentRepo } from "../repos/agents.js"
import { companyRepo } from "../repos/companies.js"
import { companySettingsRepo } from "../repos/companySettings.js"
import { goalRepo } from "../repos/goals.js"
import { hireProposalRepo } from "../repos/hireProposals.js"
import { issueRelationRepo } from "../repos/issueRelations.js"
import { issueRepo } from "../repos/issues.js"
import { mcpServerRepo } from "../repos/mcpServers.js"
import { mergeProposalRepo } from "../repos/mergeProposals.js"
import { messageRepo } from "../repos/messages.js"
import { planProposalRepo } from "../repos/planProposals.js"
import { projectRepo } from "../repos/projects.js"
import { runRepo } from "../repos/runs.js"
import { secretsRepo } from "../repos/secrets.js"

export const buildRepos = (db: DB) => ({
  companies: companyRepo(db),
  companySettings: companySettingsRepo(db),
  secrets: secretsRepo(db),
  agentConfigurations: agentConfigurationRepo(db),
  agents: agentRepo(db),
  mcpServers: mcpServerRepo(db),
  projects: projectRepo(db),
  issues: issueRepo(db),
  issueRelations: issueRelationRepo(db),
  messages: messageRepo(db),
  goals: goalRepo(db),
  runs: runRepo(db),
  activity: activityRepo(db),
  hireProposals: hireProposalRepo(db),
  planProposals: planProposalRepo(db),
  mergeProposals: mergeProposalRepo(db),
})

export type Repos = ReturnType<typeof buildRepos>
