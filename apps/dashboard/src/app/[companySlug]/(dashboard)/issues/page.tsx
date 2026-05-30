import { Suspense } from "react"
import { IssuesPageContent } from "./IssuesPageContent"

export default function IssuesPage() {
  return (
    <Suspense fallback={null}>
      <IssuesPageContent />
    </Suspense>
  )
}
