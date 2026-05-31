"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { DropdownMenu, Flex, Text } from "@radix-ui/themes"
import type { Company } from "@gothenburg/protocol"
import { useAgents, useCompanies, useHireProposals, useProjects } from "../../lib/hooks"
import { useActiveCompany, useCompanyHref } from "../../lib/activeCompany"
import styles from "./Sidebar.module.css"

function Icon({ name, size = 16 }: { name: string; size?: number }) {
  const icons: Record<string, React.ReactNode> = {
    dashboard: (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="2" y="2" width="5" height="5" rx="1" />
        <rect x="9" y="2" width="5" height="5" rx="1" />
        <rect x="2" y="9" width="5" height="5" rx="1" />
        <rect x="9" y="9" width="5" height="5" rx="1" />
      </svg>
    ),
    inbox: (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M2 6l6 4 6-4" />
        <rect x="2" y="3" width="12" height="10" rx="1" />
      </svg>
    ),
    issues: (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="8" cy="8" r="6" />
        <path d="M8 5v3" />
        <circle cx="8" cy="11" r="0.5" fill="currentColor" />
      </svg>
    ),
    routines: (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M2 8a6 6 0 1 1 12 0" />
        <path d="M14 8a6 6 0 1 1-12 0" />
      </svg>
    ),
    goals: (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="8" cy="8" r="6" />
        <circle cx="8" cy="8" r="3" />
        <circle cx="8" cy="8" r="1" fill="currentColor" />
      </svg>
    ),
    project: (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M2 4h12M2 8h12M2 12h8" />
      </svg>
    ),
    org: (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="5" y="2" width="6" height="4" rx="1" />
        <rect x="1" y="10" width="5" height="4" rx="1" />
        <rect x="10" y="10" width="5" height="4" rx="1" />
        <path d="M8 6v2M8 8H3.5M8 8h4.5M3.5 8v2M12.5 8v2" />
      </svg>
    ),
    skills: (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M8 2l2 4 4 .5-3 3 .5 4L8 12l-3.5 1.5.5-4-3-3L6 6z" />
      </svg>
    ),
    costs: (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="8" cy="8" r="6" />
        <path d="M8 4v8M6 6h4M6 10h4" />
      </svg>
    ),
    activity: (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M2 8h3l2-4 2 8 2-4h3" />
      </svg>
    ),
    settings: (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="8" cy="8" r="2" />
        <path d="M8 2v2M8 12v2M2 8h2M12 8h2M3.8 3.8l1.4 1.4M10.8 10.8l1.4 1.4M3.8 12.2l1.4-1.4M10.8 5.2l1.4-1.4" />
      </svg>
    ),
    plus: (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M8 3v10M3 8h10" />
      </svg>
    ),
  }
  return <span className={styles.icon}>{icons[name] || null}</span>
}

function StatusDot({ status }: { status: string }) {
  const colorMap: Record<string, string> = {
    running: "var(--green-9)",
    idle: "var(--gray-8)",
    paused: "var(--yellow-9)",
    error: "var(--red-9)",
  }
  return (
    <span
      className={styles.statusDot}
      style={{ background: colorMap[status] || "var(--gray-8)" }}
    />
  )
}

type NavItemProps = {
  href: string
  icon?: string
  label: string
  badge?: string | number
  active?: boolean
  statusDot?: string
}

function NavItem({ href, icon, label, badge, active, statusDot }: NavItemProps) {
  return (
    <Link href={href} className={`${styles.navItem} ${active ? styles.active : ""}`}>
      {statusDot ? <StatusDot status={statusDot} /> : icon && <Icon name={icon} />}
      <span className={styles.navLabel}>{label}</span>
      {badge && (
        <span className={styles.liveBadge}>{badge}</span>
      )}
    </Link>
  )
}

type SectionProps = {
  title: string
  children: React.ReactNode
  collapsible?: boolean
  action?: React.ReactNode
}

function Section({ title, children, collapsible, action }: SectionProps) {
  const [expanded, setExpanded] = useState(true)

  return (
    <div className={styles.section}>
      <Flex justify="between" align="center" className={styles.sectionHeader}>
        <button
          className={styles.sectionTitle}
          onClick={() => collapsible && setExpanded(!expanded)}
        >
          {collapsible && <span className={styles.chevron}>{expanded ? "▾" : "▸"}</span>}
          <Text size="1" className={styles.sectionLabel}>
            {title}
          </Text>
        </button>
        {action}
      </Flex>
      {expanded && <div className={styles.sectionContent}>{children}</div>}
    </div>
  )
}

/**
 * Drop-down listing every company plus a "+ New company" item. Selecting a
 * different company navigates to `/<newSlug>/<currentSection>` so the user
 * stays on the same tab (issues, agents, etc.).
 */
function CompanySwitcher({ active }: { active: Company }) {
  const router = useRouter()
  const pathname = usePathname()
  const { data: companies } = useCompanies()

  const subPath = (() => {
    const parts = pathname.split("/").filter(Boolean)
    if (parts.length <= 1) return ""
    return "/" + parts.slice(1).join("/")
  })()

  const switchTo = (slug: string) => {
    if (slug === active.slug) return
    router.push(`/${slug}${subPath}`)
  }

  const initial = active.name.slice(0, 1).toUpperCase()

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        <button type="button" className={styles.companySwitcher} aria-label="Switch company">
          <span className={styles.companyLogo}>
            <span className={styles.companyInitial}>{initial}</span>
          </span>
          <Text size="2" weight="medium" className={styles.companyName}>
            {active.name}
          </Text>
          <span className={styles.companySwitcherCaret}>▾</span>
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content>
        {(companies ?? []).map((c) => (
          <DropdownMenu.Item
            key={c.id}
            onSelect={(e) => {
              e.preventDefault()
              switchTo(c.slug)
            }}
          >
            <span style={{ flex: 1 }}>{c.name}</span>
            {c.id === active.id && <span style={{ marginLeft: 8, opacity: 0.6 }}>✓</span>}
          </DropdownMenu.Item>
        ))}
        <DropdownMenu.Separator />
        <DropdownMenu.Item
          onSelect={(e) => {
            e.preventDefault()
            router.push("/new-company")
          }}
        >
          + New company
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  )
}

export function Sidebar() {
  const pathname = usePathname()
  const company = useActiveCompany()
  const href = useCompanyHref()
  const { data: agents } = useAgents()
  const { data: projects } = useProjects()
  const { data: pendingProposals } = useHireProposals("pending")
  const allAgents = agents ?? []
  const liveCount = allAgents.filter((a) => a.status === "running").length
  const pendingInboxCount = pendingProposals?.length ?? 0

  const dashboardHref = `/${company.slug}`
  const isActive = (subPath: string) => {
    const target = href(subPath)
    return pathname === target || pathname.startsWith(target + "/")
  }

  return (
    <aside className={styles.sidebar}>
      <div className={styles.companyHeader}>
        <CompanySwitcher active={company} />
      </div>

      <nav className={styles.nav}>
        <div className={styles.primaryNav}>
          <Link href={href("/issues?create=1")} className={styles.newIssueBtn}>
            <Icon name="plus" size={14} />
            <span>New Issue</span>
          </Link>

          <NavItem
            href={dashboardHref}
            icon="dashboard"
            label="Dashboard"
            badge={liveCount > 0 ? `${liveCount} live` : undefined}
            active={pathname === dashboardHref}
          />
          <NavItem
            href={href("/inbox")}
            icon="inbox"
            label="Inbox"
            badge={pendingInboxCount > 0 ? String(pendingInboxCount) : undefined}
            active={isActive("/inbox")}
          />
        </div>

        <Section title="Work">
          <NavItem href={href("/issues")} icon="issues" label="Issues" active={isActive("/issues")} />
          <NavItem href={href("/routines")} icon="routines" label="Routines" active={isActive("/routines")} />
          <NavItem href={href("/goals")} icon="goals" label="Goals" active={isActive("/goals")} />
        </Section>

        <Section
          title="Projects"
          collapsible
          action={
            <button className={styles.sectionAction}>
              <Icon name="plus" size={12} />
            </button>
          }
        >
          {(projects ?? []).map((project) => (
            <NavItem
              key={project.id}
              href={href(`/projects/${project.slug}`)}
              icon="project"
              label={project.name}
              active={isActive(`/projects/${project.slug}`)}
            />
          ))}
        </Section>

        <Section
          title="Agents"
          collapsible
          action={
            <button className={styles.sectionAction}>
              <Icon name="plus" size={12} />
            </button>
          }
        >
          {allAgents.map((agent) => (
            <NavItem
              key={agent.id}
              href={href(`/agents/${agent.id}`)}
              statusDot={agent.status}
              label={agent.name}
              badge={agent.status === "running" ? "live" : undefined}
              active={isActive(`/agents/${agent.id}`)}
            />
          ))}
        </Section>

        <Section title="Company">
          <NavItem href={href("/org")} icon="org" label="Org" active={isActive("/org")} />
          <NavItem
            href={href("/agent-configurations")}
            icon="settings"
            label="Agent Configs"
            active={isActive("/agent-configurations")}
          />
          <NavItem href={href("/skills")} icon="skills" label="Skills" active={isActive("/skills")} />
          <NavItem href={href("/costs")} icon="costs" label="Costs" active={isActive("/costs")} />
          <NavItem href={href("/activity")} icon="activity" label="Activity" active={isActive("/activity")} />
          <NavItem href={href("/settings")} icon="settings" label="Settings" active={isActive("/settings")} />
        </Section>
      </nav>

      <div className={styles.userMenu}>
        <div className={styles.userAvatar}>BO</div>
        <Text size="2">Board</Text>
      </div>
    </aside>
  )
}
