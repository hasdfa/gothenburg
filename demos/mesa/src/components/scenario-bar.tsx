"use client"

import type { Scenario } from "../lib/types"

type Props = {
  scenarios: Scenario[]
  activeScenario: { id: string; index: number } | null
  onStep: (id: string) => void
  onRunAll: (id: string) => void
}

export const ScenarioBar = ({ scenarios, activeScenario, onStep, onRunAll }: Props) => {
  return (
    <section className="scenarioBar">
      <div className="scenarioBarHeader">
        <h2>Scenarios</h2>
        <p>Click a card to advance one step at a time, or run the whole flow.</p>
      </div>
      <div className="scenarioGrid">
        {scenarios.map((scenario) => {
          const active = activeScenario?.id === scenario.id
          const stepIndex = active ? activeScenario.index : 0
          const total = scenario.steps.length
          const nextStep = scenario.steps[stepIndex]
          const remaining = total - stepIndex
          return (
            <article key={scenario.id} className={`scenarioCard${active ? " is-active" : ""}`}>
              <header>
                <h3>{scenario.title}</h3>
                <span className="scenarioMeta">
                  {stepIndex} / {total}
                </span>
              </header>
              <p className="scenarioSummary">{scenario.summary}</p>
              {nextStep ? (
                <p className="scenarioNext">
                  <strong>Next:</strong> {nextStep.description}
                </p>
              ) : (
                <p className="scenarioNext scenarioNext--complete">All steps performed.</p>
              )}
              <div className="scenarioActions">
                <button
                  type="button"
                  className="scenarioButton"
                  onClick={() => onStep(scenario.id)}
                >
                  {active && remaining > 0 ? `Step (${remaining} left)` : "Run step"}
                </button>
                <button
                  type="button"
                  className="scenarioButton scenarioButton--ghost"
                  onClick={() => onRunAll(scenario.id)}
                >
                  Run all
                </button>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
