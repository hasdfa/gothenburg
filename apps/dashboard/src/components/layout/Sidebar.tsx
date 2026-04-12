"use client"

import { useState, useEffect } from "react"
import { Box, Flex, Text, ScrollArea, Separator, Spinner } from "@radix-ui/themes"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { LayoutDashboard, ListTodo, Settings, Plus, FolderOpen, Milestone as MilestoneIcon, Zap, LogOut, User as UserIcon } from "lucide-react"
import { useTeams } from "@/hooks/use-teams"
import { useProjects } from "@/hooks/use-projects"
import { useMilestones } from "@/hooks/use-milestones"
import { useSession } from "@/hooks/use-session"
import { authClient } from "@/lib/auth-client"

export function Sidebar() {
  const pathname = usePathname()
  const router = useRouter()
  const { user } = useSession()
  const { teams, isLoading: teamsLoading } = useTeams()
  const [selectedTeamId, setSelectedTeamId] = useState<string | undefined>(undefined)
  const [selectedProjectId, setSelectedProjectId] = useState<string | undefined>(undefined)
  const { projects, isLoading: projectsLoading } = useProjects(selectedTeamId)
  const { milestones, isLoading: milestonesLoading } = useMilestones(selectedProjectId)

  // Auto-select the first team, or derive from URL
  useEffect(() => {
    const match = pathname.match(/^\/teams\/([^/]+)/)
    if (match) {
      setSelectedTeamId(match[1])
    } else if (teams.length > 0 && !selectedTeamId) {
      setSelectedTeamId(teams[0].id)
    }
  }, [teams, pathname, selectedTeamId])

  // Derive selectedProjectId from URL — clear when navigating away
  useEffect(() => {
    const match = pathname.match(/^\/teams\/[^/]+\/projects\/([^/]+)/)
    setSelectedProjectId(match ? match[1] : undefined)
  }, [pathname])

  return (
    <Box
      style={{
        width: "var(--sidebar-width)",
        minWidth: "var(--sidebar-width)",
        height: "100vh",
        background: "var(--sidebar-bg)",
        borderRight: "1px solid var(--sidebar-border)",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Workspace Logo */}
      <Flex align="center" gap="2" px="4" py="3">
        <Box
          style={{
            width: 24, height: 24, borderRadius: 6,
            background: "var(--iris-9)",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}
        >
          <Text size="1" weight="bold" style={{ color: "white" }}>G</Text>
        </Box>
        <Text size="2" weight="bold">Gothenburg</Text>
      </Flex>

      <Separator size="4" />

      {/* Navigation */}
      <Flex direction="column" gap="1" px="2" py="2">
        <SidebarLink href="/" icon={<LayoutDashboard size={16} />} label="Dashboard" active={pathname === "/"} />
        <SidebarLink href="/my-tasks" icon={<ListTodo size={16} />} label="My Tasks" active={pathname === "/my-tasks"} />
        <SidebarLink href="/sessions" icon={<Zap size={16} />} label="Sessions" active={pathname === "/sessions"} />
      </Flex>

      <Separator size="4" />

      {/* Teams / Projects Section */}
      <Box px="3" py="2">
        <Flex align="center" justify="between">
          <Text size="1" weight="medium" color="gray" style={{ textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Projects
          </Text>
          <Box style={{ cursor: "pointer", opacity: 0.5 }}>
            <Plus size={14} />
          </Box>
        </Flex>
      </Box>

      <ScrollArea style={{ flex: 1 }}>
        <Flex direction="column" gap="1" px="2">
          {teamsLoading ? (
            <Flex align="center" justify="center" py="4">
              <Spinner size="2" />
            </Flex>
          ) : teams.length === 0 ? (
            <Box px="2" py="4">
              <Text size="2" color="gray">No teams yet</Text>
            </Box>
          ) : (
            <>
              {teams.map((team) => (
                <Box key={team.id}>
                  <Box
                    px="2"
                    py="1"
                    style={{ cursor: "pointer" }}
                    onClick={() => {
                      setSelectedTeamId(team.id)
                      router.push(`/teams/${team.id}`)
                    }}
                  >
                    <Text size="1" weight="medium" color={selectedTeamId === team.id ? undefined : "gray"}>
                      {team.name}
                    </Text>
                  </Box>
                  {selectedTeamId === team.id && (
                    <Flex direction="column" gap="1" pl="2">
                      {projectsLoading ? (
                        <Flex align="center" py="2" px="2">
                          <Spinner size="1" />
                        </Flex>
                      ) : projects.length === 0 ? (
                        <Box px="2" py="1">
                          <Text size="1" color="gray">No projects</Text>
                        </Box>
                      ) : (
                        projects.map((project) => {
                          const projectPath = `/teams/${team.id}/projects/${project.id}`
                          const isActive = pathname.startsWith(projectPath)
                          return (
                            <Box key={project.id}>
                              <SidebarLink
                                href={projectPath}
                                icon={<FolderOpen size={14} />}
                                label={project.name}
                                active={isActive}
                              />
                              {isActive && selectedProjectId === project.id && (
                                <Flex direction="column" gap="1" pl="3">
                                  {milestonesLoading ? (
                                    <Flex align="center" py="1" px="2">
                                      <Spinner size="1" />
                                    </Flex>
                                  ) : milestones.length === 0 ? (
                                    <Box px="2" py="1">
                                      <Text size="1" color="gray">No milestones</Text>
                                    </Box>
                                  ) : (
                                    milestones.map((milestone) => {
                                      const milestonePath = `${projectPath}/milestones/${milestone.id}`
                                      const isMilestoneActive = pathname.startsWith(milestonePath)
                                      return (
                                        <SidebarLink
                                          key={milestone.id}
                                          href={milestonePath}
                                          icon={<MilestoneIcon size={12} />}
                                          label={milestone.name}
                                          active={isMilestoneActive}
                                        />
                                      )
                                    })
                                  )}
                                </Flex>
                              )}
                            </Box>
                          )
                        })
                      )}
                    </Flex>
                  )}
                </Box>
              ))}
            </>
          )}
        </Flex>
      </ScrollArea>

      <Separator size="4" />

      {/* Bottom nav */}
      <Flex direction="column" gap="1" px="2" py="2">
        <SidebarLink href="/settings" icon={<Settings size={16} />} label="Settings" active={pathname === "/settings"} />
        {user && (
          <>
            <Separator size="4" my="1" />
            <Flex align="center" gap="2" px="2" py="1" style={{ minWidth: 0 }}>
              <Box
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: "50%",
                  background: "var(--iris-a4)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                  overflow: "hidden",
                }}
              >
                {user.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={user.image} alt={user.name ?? ""} style={{ width: 24, height: 24 }} />
                ) : (
                  <UserIcon size={12} />
                )}
              </Box>
              <Text
                size="1"
                style={{
                  flex: 1,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {user.name ?? user.email}
              </Text>
              <Box
                title="Sign out"
                style={{ cursor: "pointer", opacity: 0.5, flexShrink: 0 }}
                onClick={() =>
                  authClient.signOut({
                    fetchOptions: {
                      onSuccess: () => {
                        router.push("/login")
                      },
                    },
                  })
                }
              >
                <LogOut size={14} />
              </Box>
            </Flex>
          </>
        )}
      </Flex>
    </Box>
  )
}

function SidebarLink({ href, icon, label, active }: { href: string; icon: React.ReactNode; label: string; active: boolean }) {
  return (
    <Link href={href} className="sidebar-link" data-active={active}>
      {icon}
      <Text size="2">{label}</Text>
    </Link>
  )
}
