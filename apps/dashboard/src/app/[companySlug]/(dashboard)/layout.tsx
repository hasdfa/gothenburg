import { notFound } from "next/navigation"
import type { Company } from "@gothenburg/protocol"
import { Sidebar } from "../../../components/layout/Sidebar"
import { ActiveCompanyProvider } from "../../../lib/activeCompany"
import styles from "./dashboard.module.css"

const API_BASE =
  process.env.NEXT_PUBLIC_PAPERCLIP_API_BASE ?? "http://localhost:3001/api"

async function fetchCompanyBySlug(slug: string): Promise<Company | null> {
  try {
    const res = await fetch(`${API_BASE}/companies/${encodeURIComponent(slug)}`, {
      cache: "no-store",
    })
    if (!res.ok) return null
    return (await res.json()) as Company
  } catch {
    return null
  }
}

export default async function DashboardLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ companySlug: string }>
}) {
  const { companySlug } = await params
  const company = await fetchCompanyBySlug(companySlug.toUpperCase())
  if (!company) notFound()

  return (
    <ActiveCompanyProvider company={company}>
      <div className={styles.dashboardLayout}>
        <Sidebar />
        <main className={styles.mainContent}>{children}</main>
      </div>
    </ActiveCompanyProvider>
  )
}
