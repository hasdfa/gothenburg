"use client"

import type { WorkspaceState } from "../lib/types"

type Props = {
  state: WorkspaceState
  onResolve: (path: string, take: "target" | "source" | "merge-both") => void
}

export const ConflictPanel = ({ state, onResolve }: Props) => {
  if (!state.pendingConflictChangeId) {
    return null
  }
  const change = state.changes[state.pendingConflictChangeId]
  if (!change || change.conflicts.length === 0) {
    return null
  }

  return (
    <div className="panel conflictPanel">
      <header className="panelHeader">
        <div>
          <h2>Pending merge conflicts</h2>
          <p>
            change <code>{change.id.slice(0, 7)}</code> is conflicted. Mesa rejects file writes here
            until you supply <code>resolutions</code>.
          </p>
        </div>
        <span className="conflictBadge">{change.conflicts.length} unresolved</span>
      </header>
      <ul className="conflictList">
        {change.conflicts.map((conflict) => (
          <li key={conflict.path} className="conflictRow">
            <header>
              <code>{conflict.path}</code>
              <div className="conflictActions">
                <button type="button" className="actionButton" onClick={() => onResolve(conflict.path, "target")}>
                  take target
                </button>
                <button type="button" className="actionButton" onClick={() => onResolve(conflict.path, "source")}>
                  take source
                </button>
                <button type="button" className="actionButton" onClick={() => onResolve(conflict.path, "merge-both")}>
                  merge both
                </button>
              </div>
            </header>
            <div className="conflictGrid">
              <div className="conflictColumn">
                <span>base</span>
                <pre>{conflict.base?.content ?? "(absent)"}</pre>
              </div>
              <div className="conflictColumn">
                <span>target</span>
                <pre>{conflict.target?.content ?? "(absent)"}</pre>
              </div>
              <div className="conflictColumn">
                <span>source</span>
                <pre>{conflict.source?.content ?? "(absent)"}</pre>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
