import type { Repos } from "./Repos.js"

export const DELIVERED_LABEL = "delivered"

/**
 * Package the final delivery for a completed orchestration root: a summary that
 * checks off the deliverables promised at the plan stage and lists the
 * completed work. Posted as a system message on the root and labeled
 * `delivered` (idempotent — only fires once). Called when the root reaches
 * done, by both the human merge-approve path and autopilot auto-completion.
 */
export function deliverRoot(repos: Repos, companyId: string, rootId: string): boolean {
  const root = repos.issues.get(rootId)
  if (!root || root.labels.includes(DELIVERED_LABEL)) return false

  const children = repos.issues.list(companyId, { parentId: rootId })
  const plan = repos.planProposals
    .list(companyId, { rootIssueId: rootId })
    .find((p) => p.status === "approved")
  const deliverables = plan?.deliverables ?? []

  const content = [
    `📦 **Delivery — ${root.identifier}: ${root.title}**`,
    deliverables.length
      ? "**Deliverables:**\n" + deliverables.map((d) => `- ✅ ${d}`).join("\n")
      : "",
    children.length
      ? "**Completed work:**\n" +
        children.map((c) => `- ${c.identifier} ${c.title} — ${c.status}`).join("\n")
      : "",
    "All sub-tasks are resolved. Artifacts live in each sub-task and the project workspace.",
  ]
    .filter(Boolean)
    .join("\n\n")

  repos.messages.create({ issueId: rootId, authorId: "system", authorType: "system", content })
  repos.issues.update(rootId, { labels: [...root.labels, DELIVERED_LABEL] })
  repos.activity.create({
    companyId,
    actorId: "system",
    actorType: "system",
    actorName: "Delivery",
    action: `delivered ${deliverables.length} deliverable(s) for`,
    targetType: "issue",
    targetId: rootId,
    targetName: root.identifier,
  })
  return true
}
