"use client"

import type { WorkspaceState } from "../lib/types"

type Summary = ReturnType<typeof import("../lib/simulation").branchSummary>

type Props = {
  state: WorkspaceState
  summary: (Summary | null)[]
}

export const BranchGraph = ({ state, summary }: Props) => {
  return (
    <div className="panel branchPanel">
      <header className="panelHeader">
        <div>
          <h2>Bookmarks</h2>
          <p>Each bookmark is a head pointer; mounting one gives an agent a writable session.</p>
        </div>
      </header>
      <ul className="branchList">
        {summary
          .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
          .map((entry) => {
            const usedBy = state.agents.filter((agent) => agent.branch === entry.bookmark.name)
            return (
              <li key={entry.bookmark.name} className="branchItem">
                <div className="branchHead">
                  <span className={`branchDot${entry.bookmark.isDefault ? " is-default" : ""}`} />
                  <code className="branchName">{entry.bookmark.name}</code>
                  {entry.bookmark.isDefault && <span className="branchTag">default</span>}
                </div>
                <div className="branchMeta">
                  <span>change {entry.bookmark.changeId.slice(0, 7)}</span>
                  <span>{entry.fileCount} files</span>
                  <span>
                    parents: {entry.change.parents.length === 0 ? "—" : entry.change.parents.map((id) => id.slice(0, 7)).join(", ")}
                  </span>
                </div>
                <div className="branchAgents">
                  {usedBy.length === 0 ? (
                    <span className="branchAgentEmpty">no agent mounted</span>
                  ) : (
                    usedBy.map((agent) => (
                      <span key={agent.id} className="branchAgentChip" style={{ borderColor: agent.accent }}>
                        <span style={{ color: agent.accent }}>{agent.emoji}</span>
                        {agent.name}
                      </span>
                    ))
                  )}
                </div>
              </li>
            )
          })}
      </ul>
    </div>
  )
}
