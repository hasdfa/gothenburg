"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { api } from "../lib/api"
import { readLastCompanySlug, writeLastCompanySlug } from "../lib/activeCompany"

export default function RootRedirector() {
  const router = useRouter()

  useEffect(() => {
    let cancelled = false
    api.companies
      .list()
      .then((companies) => {
        if (cancelled) return
        if (companies.length === 0) {
          router.replace("/new-company")
          return
        }
        const lastSlug = readLastCompanySlug()
        // Trust lastSlug only if it still names a real company — otherwise
        // a deleted/renamed company would strand the user on a 404.
        const target =
          (lastSlug && companies.find((c) => c.slug === lastSlug)) ?? companies[0]
        if (target.slug !== lastSlug) writeLastCompanySlug(target.slug)
        router.replace(`/${target.slug}`)
      })
      .catch(() => {
        if (!cancelled) router.replace("/new-company")
      })
    return () => {
      cancelled = true
    }
  }, [router])

  return null
}
