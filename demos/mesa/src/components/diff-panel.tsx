"use client"

import { useMemo } from "react"
import type { FileEntry, WorkspaceState } from "../lib/types"
import { fileAt } from "../lib/simulation"

type Props = {
  state: WorkspaceState
  branch: string
  path: string | null
  file: FileEntry | null
}

const computeDiff = (left: string, right: string) => {
  const leftLines = left.split("\n")
  const rightLines = right.split("\n")
  const max = Math.max(leftLines.length, rightLines.length)
  const rows: { kind: "context" | "added" | "deleted" | "changed"; left: string; right: string }[] = []
  for (let i = 0; i < max; i += 1) {
    const l = leftLines[i] ?? ""
    const r = rightLines[i] ?? ""
    if (l === r) {
      rows.push({ kind: "context", left: l, right: r })
    } else if (!l) {
      rows.push({ kind: "added", left: "", right: r })
    } else if (!r) {
      rows.push({ kind: "deleted", left: l, right: "" })
    } else {
      rows.push({ kind: "changed", left: l, right: r })
    }
  }
  return rows
}

export const DiffPanel = ({ state, branch, path, file }: Props) => {
  const baseFile = useMemo(() => {
    if (!path) {
      return null
    }
    const main = state.bookmarks.find((entry) => entry.isDefault)
    if (!main || main.changeId === state.bookmarks.find((entry) => entry.name === branch)?.changeId) {
      return file
    }
    return fileAt(state, main.name, path) ?? null
  }, [state, path, branch, file])

  if (!path) {
    return (
      <div className="panel diffPanel">
        <header className="panelHeader">
          <h2>Diff & content</h2>
          <p>Select a path from the file tree to inspect its current bytes and a comparison against main.</p>
        </header>
        <div className="emptyHint">no file selected</div>
      </div>
    )
  }

  const diff = computeDiff(baseFile?.content ?? "", file?.content ?? "")
  const isOnMain = state.bookmarks.find((entry) => entry.isDefault)?.name === branch

  return (
    <div className="panel diffPanel">
      <header className="panelHeader">
        <div>
          <h2>{path}</h2>
          <p>
            mounted on <code>{branch}</code> · {file?.content.length ?? 0} bytes ·{" "}
            <code>{file?.mode ?? "100644"}</code>
            {file?.type === "symlink" ? " (symlink)" : ""}
          </p>
        </div>
        {!isOnMain && (
          <span className="diffNote">comparing {branch} ↔ main</span>
        )}
      </header>
      {file ? (
        isOnMain ? (
          <pre className="diffViewer single">
            {file.content || "(empty file)"}
          </pre>
        ) : (
          <div className="diffViewer">
            {diff.map((row, idx) => (
              <div key={idx} className={`diffRow diff-${row.kind}`}>
                <span className="diffSign">
                  {row.kind === "added" ? "+" : row.kind === "deleted" ? "-" : row.kind === "changed" ? "~" : " "}
                </span>
                <span className="diffLine">{row.kind === "deleted" ? row.left : row.right || row.left}</span>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="emptyHint">file not present in {branch}</div>
      )}
    </div>
  )
}
