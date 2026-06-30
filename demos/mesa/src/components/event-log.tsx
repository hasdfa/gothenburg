"use client"

import { useMemo } from "react"
import type { EventEntry, WorkspaceState } from "../lib/types"

type Props = {
  state: WorkspaceState
}

const KIND_LABEL: Record<EventEntry["kind"], string> = {
  read: "read",
  write: "write",
  delete: "delete",
  "branch.create": "branch",
  "branch.move": "publish",
  merge: "merge",
  "merge.conflict": "conflict",
  "merge.resolve": "resolve",
  blocked: "blocked",
  info: "info",
}

const KIND_COLOR: Record<EventEntry["kind"], string> = {
  read: "#5b8def",
  write: "#7e6cff",
  delete: "#e26464",
  "branch.create": "#6cafa4",
  "branch.move": "#69b07e",
  merge: "#69b07e",
  "merge.conflict": "#d97e5b",
  "merge.resolve": "#a06cb8",
  blocked: "#d05656",
  info: "#9aa1ad",
}

export const EventLog = ({ state }: Props) => {
  const events = useMemo(() => [...state.events].reverse(), [state.events])
  const byAgentId = useMemo(() => new Map(state.agents.map((agent) => [agent.id, agent])), [state.agents])

  return (
    <div className="panel eventPanel">
      <header className="panelHeader">
        <div>
          <h2>Activity</h2>
          <p>Every Mesa-equivalent operation streams here, including blocked attempts.</p>
        </div>
        <span className="eventCount">{state.events.length}</span>
      </header>
      <ul className="eventList">
        {events.map((event) => {
          const agent = byAgentId.get(event.agentId)
          return (
            <li key={event.id} className="eventRow">
              <span
                className="eventKind"
                style={{
                  background: `${KIND_COLOR[event.kind]}1f`,
                  color: KIND_COLOR[event.kind],
                  borderColor: `${KIND_COLOR[event.kind]}55`,
                }}
              >
                {KIND_LABEL[event.kind]}
              </span>
              <div className="eventBody">
                <p className="eventDetail">
                  {agent ? (
                    <strong style={{ color: agent.accent }}>
                      {agent.emoji} {agent.name}
                    </strong>
                  ) : (
                    <strong>system</strong>
                  )}{" "}
                  {event.detail}
                </p>
                <span className="eventMeta">
                  {new Date(event.timestamp).toLocaleTimeString()} · {event.changeId ? `change ${event.changeId.slice(0, 7)}` : "—"}
                </span>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
