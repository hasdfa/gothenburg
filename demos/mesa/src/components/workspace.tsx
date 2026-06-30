"use client"

import { useCallback, useMemo, useReducer, useState } from "react"
import {
  branchSummary,
  createInitialState,
  fileAt,
  performCheckout,
  performMerge,
  performPublish,
  performRead,
  performWrite,
  resolveConflict,
  selectAgent,
  selectPath,
} from "../lib/simulation"
import { scenarios } from "../lib/scenarios"
import type { ScenarioStep, WorkspaceState } from "../lib/types"
import { AgentDeck } from "./agent-deck"
import { BranchGraph } from "./branch-graph"
import { DiffPanel } from "./diff-panel"
import { EventLog } from "./event-log"
import { FileTree } from "./file-tree"
import { ScenarioBar } from "./scenario-bar"
import { ConflictPanel } from "./conflict-panel"

type Action =
  | { type: "reset" }
  | { type: "set"; next: WorkspaceState }
  | { type: "patch"; patch: (state: WorkspaceState) => WorkspaceState }

const reducer = (state: WorkspaceState, action: Action): WorkspaceState => {
  switch (action.type) {
    case "reset":
      return createInitialState()
    case "set":
      return action.next
    case "patch":
      return action.patch(state)
    default:
      return state
  }
}

export const Workspace = () => {
  const [state, dispatch] = useReducer(reducer, undefined, createInitialState)
  const [activeScenario, setActiveScenario] = useState<{ id: string; index: number } | null>(null)

  const dispatchPatch = useCallback((patch: (state: WorkspaceState) => WorkspaceState) => {
    dispatch({ type: "patch", patch })
  }, [])

  const runStep = useCallback((step: ScenarioStep) => {
    dispatchPatch((current) => step.perform(current))
  }, [dispatchPatch])

  const handleScenario = useCallback(
    (id: string) => {
      const scenario = scenarios.find((entry) => entry.id === id)
      if (!scenario) {
        return
      }
      // Run the next step in the scenario sequence (or restart if completed).
      const current = activeScenario && activeScenario.id === id ? activeScenario.index : 0
      const step = scenario.steps[current]
      if (!step) {
        return
      }
      runStep(step)
      const nextIndex = current + 1
      if (nextIndex >= scenario.steps.length) {
        setActiveScenario(null)
      } else {
        setActiveScenario({ id, index: nextIndex })
      }
    },
    [activeScenario, runStep],
  )

  const handleRunAll = useCallback(
    (id: string) => {
      const scenario = scenarios.find((entry) => entry.id === id)
      if (!scenario) {
        return
      }
      dispatchPatch((current) => scenario.steps.reduce((acc, step) => step.perform(acc), current))
      setActiveScenario(null)
    },
    [dispatchPatch],
  )

  const reset = useCallback(() => {
    dispatch({ type: "reset" })
    setActiveScenario(null)
  }, [])

  const selectedAgent = state.agents.find((agent) => agent.id === state.selectedAgentId) ?? state.agents[0]
  const branchOnView = selectedAgent?.branch ?? "main"

  const summary = useMemo(() => {
    return state.bookmarks.map((bookmark) => branchSummary(state, bookmark.name)).filter(Boolean)
  }, [state])

  const selectedFile = state.selectedPath
    ? fileAt(state, branchOnView, state.selectedPath) ?? null
    : null

  return (
    <div className="workspace">
      <header className="workspaceHeader">
        <div className="brand">
          <span className="brandMark">⌬</span>
          <div>
            <h1>Mesa Workspace</h1>
            <p>Multiple agents, shared filesystem. Each window shows what Mesa allows or rejects.</p>
          </div>
        </div>
        <div className="headerActions">
          <span className="orgBadge">org · default</span>
          <button type="button" className="resetButton" onClick={reset}>
            Reset state
          </button>
        </div>
      </header>

      <ScenarioBar
        scenarios={scenarios}
        activeScenario={activeScenario}
        onStep={handleScenario}
        onRunAll={handleRunAll}
      />

      <section className="workspaceGrid">
        <aside className="leftRail">
          <FileTree
            state={state}
            branch={branchOnView}
            selectedPath={state.selectedPath}
            onSelect={(path) => dispatchPatch((current) => selectPath(current, path))}
          />
          <BranchGraph state={state} summary={summary} />
        </aside>

        <main className="centerColumn">
          <AgentDeck
            state={state}
            onSelectAgent={(id) => dispatchPatch((current) => selectAgent(current, id))}
            onCheckout={(agentId, branch) =>
              dispatchPatch((current) => performCheckout(current, agentId, branch))
            }
            onPublish={(agentId) => dispatchPatch((current) => performPublish(current, agentId))}
            onWriteSample={(agentId, path) =>
              dispatchPatch((current) =>
                performWrite(
                  current,
                  agentId,
                  path,
                  `// touched by ${agentId} at ${new Date().toLocaleTimeString()}\n${
                    fileAt(current, current.agents.find((agent) => agent.id === agentId)?.branch ?? "main", path)?.content ?? ""
                  }`,
                ),
              )
            }
            onRead={(agentId, path) =>
              dispatchPatch((current) => performRead(current, agentId, path))
            }
            onMerge={(agentId, target, source) =>
              dispatchPatch((current) => performMerge(current, agentId, target, source))
            }
          />

          <ConflictPanel
            state={state}
            onResolve={(path, take) =>
              dispatchPatch((current) =>
                resolveConflict(current, current.selectedAgentId ?? "operator", path, take),
              )
            }
          />

          <DiffPanel
            state={state}
            branch={branchOnView}
            path={state.selectedPath}
            file={selectedFile}
          />
        </main>

        <aside className="rightRail">
          <EventLog state={state} />
        </aside>
      </section>
    </div>
  )
}
