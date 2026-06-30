import {
  performBranch,
  performCheckout,
  performDelete,
  performMerge,
  performPublish,
  performRead,
  performWrite,
  selectAgent,
  selectPath,
} from "./simulation"
import type { Scenario } from "./types"

export const scenarios: Scenario[] = [
  {
    id: "legal-redline",
    title: "Legal redlines on a branch",
    summary:
      "Legal forks main into a writable change, edits the master agreement, and publishes the bookmark for review.",
    steps: [
      {
        agentId: "legal",
        description: "Fork main into legal/redline and rewrite the liability clause",
        perform: (state) => {
          let next = selectAgent(state, "legal")
          next = performBranch(next, "legal", "legal/redline")
          next = performWrite(
            next,
            "legal",
            "legal/msa/omega-msa.md",
            [
              "# Master Service Agreement — Omega (redline)",
              "",
              "## 1. Term",
              "Initial term: 24 months. Auto-renews unless either party gives 60 days notice.",
              "",
              "## 2. Liability",
              "Mutual cap at 2x fees paid in the prior 12 months. Carve-outs for IP, confidentiality, and willful misconduct.",
              "",
              "## 3. IP",
              "Customer owns deliverables on payment.",
              "",
              "## 4. Data Processing",
              "Vendor processes Personal Data only on documented instructions.",
            ].join("\n"),
          )
          return selectPath(next, "legal/msa/omega-msa.md")
        },
      },
      {
        agentId: "legal",
        description: "Publish the bookmark so the operator can review it",
        perform: (state) => performPublish(state, "legal"),
      },
    ],
  },
  {
    id: "claims-parallel",
    title: "Claims agent works in parallel",
    summary:
      "While Legal is on its branch, Claims forks its own change, updates a claim file, and adds a note. The two branches stay isolated.",
    steps: [
      {
        agentId: "claims",
        description: "Fork main into claims/triage and bump the claim status",
        perform: (state) => {
          let next = selectAgent(state, "claims")
          next = performBranch(next, "claims", "claims/triage")
          next = performWrite(
            next,
            "claims",
            "claims/2026/Q2/claim-1842.json",
            JSON.stringify(
              {
                id: "1842",
                status: "investigating",
                notes: ["initial intake recorded", "adjuster assigned: Maria"],
                amount: 12_400,
                next_review: "2026-05-08",
              },
              null,
              2,
            ),
          )
          return selectPath(next, "claims/2026/Q2/claim-1842.json")
        },
      },
      {
        agentId: "claims",
        description: "Append a new attachment listing",
        perform: (state) =>
          performWrite(
            state,
            "claims",
            "claims/2026/Q2/claim-1842-attachments.txt",
            ["receipts.pdf", "police-report.pdf", "adjuster-photos.zip"].join("\n"),
          ),
      },
      {
        agentId: "claims",
        description: "Publish claims/triage",
        perform: (state) => performPublish(state, "claims"),
      },
    ],
  },
  {
    id: "audit-readonly",
    title: "Audit agent is read-only",
    summary:
      "The audit agent is mounted with scope `read`. It can browse every branch but any write attempt is rejected with EROFS.",
    steps: [
      {
        agentId: "audit",
        description: "Read internal-controls.md from main",
        perform: (state) => {
          let next = selectAgent(state, "audit")
          next = performCheckout(next, "audit", "main")
          next = performRead(next, "audit", "audit/quarterly/internal-controls.md")
          return selectPath(next, "audit/quarterly/internal-controls.md")
        },
      },
      {
        agentId: "audit",
        description: "Try to write — Mesa rejects with EROFS",
        perform: (state) =>
          performWrite(
            state,
            "audit",
            "audit/quarterly/internal-controls.md",
            "tampered content",
          ),
      },
      {
        agentId: "audit",
        description: "Switch to legal/redline and read the redlined contract",
        perform: (state) => {
          let next = performCheckout(state, "audit", "legal/redline")
          next = performRead(next, "audit", "legal/msa/omega-msa.md")
          return selectPath(next, "legal/msa/omega-msa.md")
        },
      },
    ],
  },
  {
    id: "merge-clean",
    title: "Operator merges a clean branch",
    summary:
      "Operator merges claims/triage into main. No path was touched on both sides, so the merge succeeds without conflicts.",
    steps: [
      {
        agentId: "operator",
        description: "Merge claims/triage → main",
        perform: (state) => {
          const next = selectAgent(state, "operator")
          return performMerge(next, "operator", "main", "claims/triage")
        },
      },
    ],
  },
  {
    id: "merge-conflict",
    title: "Conflicting edit triggers a merge conflict",
    summary:
      "Both Legal and the Operator edit the MSA differently. Mesa surfaces the conflict; the Operator resolves it by taking the source side.",
    steps: [
      {
        agentId: "operator",
        description: "Operator hot-fixes the MSA on main",
        perform: (state) => {
          let next = selectAgent(state, "operator")
          next = performCheckout(next, "operator", "main")
          next = performWrite(
            next,
            "operator",
            "legal/msa/omega-msa.md",
            [
              "# Master Service Agreement — Omega (hotfix)",
              "",
              "## 1. Term",
              "Initial term: 12 months. Auto-renews unless either party gives 30 days notice.",
              "",
              "## 2. Liability",
              "Mutual cap at fees paid in the prior 12 months.",
              "",
              "## 3. IP",
              "Customer owns deliverables on payment.",
            ].join("\n"),
          )
          next = performPublish(next, "operator")
          return selectPath(next, "legal/msa/omega-msa.md")
        },
      },
      {
        agentId: "operator",
        description: "Try to merge legal/redline → main (conflict expected)",
        perform: (state) => performMerge(state, "operator", "main", "legal/redline"),
      },
    ],
  },
  {
    id: "cleanup",
    title: "Claims drops a stale attachment",
    summary:
      "Claims marks the police-report attachment as stale and deletes it. The change shows the file removed.",
    steps: [
      {
        agentId: "claims",
        description: "Delete claim-1842-attachments.txt from claims/triage",
        perform: (state) => {
          let next = selectAgent(state, "claims")
          next = performCheckout(next, "claims", "claims/triage")
          next = performDelete(next, "claims", "claims/2026/Q2/claim-1842-attachments.txt")
          return selectPath(next, "claims/2026/Q2/claim-1842.json")
        },
      },
    ],
  },
]

export const findScenario = (id: string) => scenarios.find((scenario) => scenario.id === id)
