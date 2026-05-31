"use client"

import { createContext, useContext, useLayoutEffect, type ReactNode } from "react"
import type { Company } from "@gothenburg/protocol"
import { setCompanyId } from "./api"

const LAST_COMPANY_SLUG_KEY = "paperclip:last-company-slug"

export function readLastCompanySlug(): string | null {
  try {
    return localStorage.getItem(LAST_COMPANY_SLUG_KEY)
  } catch {
    return null
  }
}

export function writeLastCompanySlug(slug: string): void {
  try {
    localStorage.setItem(LAST_COMPANY_SLUG_KEY, slug)
  } catch {
    // ignored — SSR or storage disabled
  }
}

const Ctx = createContext<Company | null>(null)

export function ActiveCompanyProvider({
  company,
  children,
}: {
  company: Company
  children: ReactNode
}) {
  // useLayoutEffect runs before the browser paints (and before child effects
  // fire), so child useAsync() loaders see the right company id on first
  // render without a flash of cross-company data.
  useLayoutEffect(() => {
    setCompanyId(company.id)
    writeLastCompanySlug(company.slug)
  }, [company.id, company.slug])

  return <Ctx.Provider value={company}>{children}</Ctx.Provider>
}

export function useActiveCompany(): Company {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error("useActiveCompany must be used inside ActiveCompanyProvider")
  return ctx
}

/**
 * Build an in-app href prefixed with the active company's slug. Routes that
 * aren't absolute paths pass through unchanged so query strings and external
 * URLs aren't mangled.
 */
export function useCompanyHref(): (path: string) => string {
  const company = useActiveCompany()
  return (path: string) => {
    if (!path.startsWith("/")) return path
    return `/${company.slug}${path}`
  }
}
