import type { Metadata } from "next"
import { Theme } from "@radix-ui/themes"
import { AppShell } from "@/components/layout/AppShell"
import "./globals.css"

export const metadata: Metadata = {
  title: "Gothenburg — AI Agent Dashboard",
  description: "Manage AI agent tasks and projects",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <Theme appearance="dark" accentColor="iris" grayColor="slate" radius="medium" scaling="100%">
          <AppShell>{children}</AppShell>
        </Theme>
      </body>
    </html>
  )
}
