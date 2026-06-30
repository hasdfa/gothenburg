"use client"

import { useMemo } from "react"
import type { Snapshot, WorkspaceState } from "../lib/types"
import { branchSummary, head } from "../lib/simulation"

type Props = {
  state: WorkspaceState
  branch: string
  selectedPath: string | null
  onSelect: (path: string) => void
}

type TreeNode = {
  name: string
  fullPath: string
  type: "dir" | "file" | "symlink"
  children?: TreeNode[]
  size?: number
}

const buildTree = (snapshot: Snapshot): TreeNode[] => {
  const root: TreeNode[] = []
  const dirs = new Map<string, TreeNode>()

  const ensureDir = (parts: string[]): TreeNode[] => {
    let parentList = root
    let pathSoFar = ""
    for (const part of parts) {
      pathSoFar = pathSoFar ? `${pathSoFar}/${part}` : part
      const existing = dirs.get(pathSoFar)
      if (existing) {
        parentList = existing.children!
        continue
      }
      const dir: TreeNode = {
        name: part,
        fullPath: pathSoFar,
        type: "dir",
        children: [],
      }
      dirs.set(pathSoFar, dir)
      parentList.push(dir)
      parentList = dir.children!
    }
    return parentList
  }

  for (const path of Object.keys(snapshot).sort()) {
    const parts = path.split("/")
    const file = parts.pop()!
    const list = ensureDir(parts)
    list.push({
      name: file,
      fullPath: path,
      type: snapshot[path]?.type ?? "file",
      size: snapshot[path]?.content.length ?? 0,
    })
  }

  return root
}

const TreeRow = ({
  node,
  depth,
  selectedPath,
  onSelect,
}: {
  node: TreeNode
  depth: number
  selectedPath: string | null
  onSelect: (path: string) => void
}) => {
  if (node.type === "dir") {
    return (
      <div className="treeGroup" style={{ paddingLeft: depth * 12 }}>
        <div className="treeRow treeDir">
          <span className="treeIcon">▸</span>
          <span className="treeName">{node.name}/</span>
        </div>
        {node.children?.map((child) => (
          <TreeRow
            key={child.fullPath}
            node={child}
            depth={depth + 1}
            selectedPath={selectedPath}
            onSelect={onSelect}
          />
        ))}
      </div>
    )
  }

  const isSelected = selectedPath === node.fullPath
  return (
    <button
      type="button"
      className={`treeRow treeFile${isSelected ? " is-selected" : ""}`}
      style={{ paddingLeft: depth * 12 + 12 }}
      onClick={() => onSelect(node.fullPath)}
    >
      <span className="treeIcon">{node.type === "symlink" ? "↪" : "•"}</span>
      <span className="treeName">{node.name}</span>
      <span className="treeMeta">{node.size}b</span>
    </button>
  )
}

export const FileTree = ({ state, branch, selectedPath, onSelect }: Props) => {
  const summary = branchSummary(state, branch)
  const tree = useMemo(() => {
    if (!summary) {
      return []
    }
    return buildTree(head(state, branch).snapshot)
  }, [state, branch, summary])

  if (!summary) {
    return null
  }

  return (
    <div className="panel filePanel">
      <header className="panelHeader">
        <div>
          <h2>Filesystem</h2>
          <p>
            mounted: <code>{branch}</code> · {summary.fileCount} files · change{" "}
            <code>{summary.change.id.slice(0, 7)}</code>
          </p>
        </div>
      </header>
      <div className="treeBody">
        {tree.length === 0 ? (
          <p className="emptyHint">empty branch</p>
        ) : (
          tree.map((node) => (
            <TreeRow
              key={node.fullPath}
              node={node}
              depth={0}
              selectedPath={selectedPath}
              onSelect={onSelect}
            />
          ))
        )}
      </div>
    </div>
  )
}
