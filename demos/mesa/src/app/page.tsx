"use client"

import dynamic from "next/dynamic"

const Workspace = dynamic(() => import("../components/workspace").then((mod) => mod.Workspace), {
  ssr: false,
  loading: () => (
    <div style={{ padding: "4rem", color: "var(--text-secondary)", textAlign: "center" }}>
      Loading Mesa workspace…
    </div>
  ),
})

export default function MesaDemoPage() {
  return <Workspace />
}
