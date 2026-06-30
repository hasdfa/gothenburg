"use client"

import { useMemo } from "react"
import type { Agent, WorkspaceState } from "../lib/types"
import { allPaths } from "../lib/simulation"

type Props = {
  state: WorkspaceState
  onSelectAgent: (id: string) => void
  onCheckout: (agentId: string, branch: string) => void
  onPublish: (agentId: string) => void
  onWriteSample: (agentId: string, path: string) => void
  onRead: (agentId: string, path: string) => void
  onMerge: (agentId: string, target: string, source: string) => void
}

const STATUS_LABEL: Record<Agent["status"], string> = {
  idle: "idle",
  working: "working",
  blocked: "blocked",
  review: "review",
}

const SCOPE_LABEL: Record<Agent["scope"], string> = {
  read: "scope: read (RO)",
  write: "scope: write",
  admin: "scope: admin",
}

export const AgentDeck = ({
  state,
  onSelectAgent,
  onCheckout,
  onPublish,
  onWriteSample,
  onRead,
  onMerge,
}: Props) => {
  const paths = useMemo(() => allPaths(state), [state])
  const branchNames = useMemo(() => state.bookmarks.map((entry) => entry.name), [state.bookmarks])

  return (
    <div className="agentDeck">
      {state.agents.map((agent) => {
        const isSelected = state.selectedAgentId === agent.id
        const targetCandidates = branchNames.filter((name) => name !== agent.branch)
        return (
          <article
            key={agent.id}
            className={`agentWindow status-${agent.status}${isSelected ? " is-selected" : ""}`}
            style={{
              ["--agent-accent" as string]: agent.accent,
            }}
            onClick={() => onSelectAgent(agent.id)}
          >
            <header className="agentHeader">
              <div className="agentTitle">
                <span className="agentMark" aria-hidden>
                  {agent.emoji}
                </span>
                <div>
                  <h3>{agent.name}</h3>
                  <p>{agent.role}</p>
                </div>
              </div>
              <div className="agentBadges">
                <span className={`statusPill status-${agent.status}`}>
                  {STATUS_LABEL[agent.status]}
                </span>
                <span className="scopePill">{SCOPE_LABEL[agent.scope]}</span>
              </div>
            </header>

            <div className="agentBody">
              <div className="agentField">
                <label>mounted bookmark</label>
                <select
                  value={agent.branch ?? "main"}
                  onChange={(event) => onCheckout(agent.id, event.target.value)}
                >
                  {state.bookmarks.map((bookmark) => (
                    <option key={bookmark.name} value={bookmark.name}>
                      {bookmark.name}
                      {bookmark.isDefault ? " (default)" : ""}
                    </option>
                  ))}
                </select>
              </div>

              <p className="agentActivity">
                <span className="liveDot" /> {agent.activity}
              </p>

              <div className="agentActions">
                <select
                  className="actionSelect"
                  defaultValue={state.selectedPath ?? paths[0]}
                  onChange={(event) => {
                    const target = event.target as HTMLSelectElement
                    target.dataset.value = event.target.value
                  }}
                  data-role="path-select"
                  id={`path-select-${agent.id}`}
                >
                  {paths.map((path) => (
                    <option key={path} value={path}>
                      {path}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="actionButton"
                  onClick={() => {
                    const select = document.getElementById(`path-select-${agent.id}`) as HTMLSelectElement | null
                    onRead(agent.id, select?.value ?? state.selectedPath ?? paths[0])
                  }}
                >
                  read
                </button>
                <button
                  type="button"
                  className="actionButton"
                  onClick={() => {
                    const select = document.getElementById(`path-select-${agent.id}`) as HTMLSelectElement | null
                    onWriteSample(agent.id, select?.value ?? state.selectedPath ?? paths[0])
                  }}
                >
                  write
                </button>
                <button
                  type="button"
                  className="actionButton"
                  onClick={() => onPublish(agent.id)}
                  disabled={!agent.lastChangeId}
                >
                  publish
                </button>
              </div>

              {agent.scope !== "read" && targetCandidates.length > 0 && (
                <div className="agentMerge">
                  <label>merge incoming branch into {agent.branch ?? "—"}</label>
                  <div className="agentMergeRow">
                    <select id={`merge-source-${agent.id}`} defaultValue={targetCandidates[0]}>
                      {targetCandidates.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="actionButton"
                      onClick={() => {
                        const select = document.getElementById(`merge-source-${agent.id}`) as HTMLSelectElement | null
                        const source = select?.value ?? targetCandidates[0]
                        onMerge(agent.id, agent.branch ?? "main", source)
                      }}
                    >
                      merge
                    </button>
                  </div>
                </div>
              )}
            </div>
          </article>
        )
      })}
    </div>
  )
}
