import type { Metadata } from "next"
import { Theme } from "@radix-ui/themes"
import "@radix-ui/themes/styles.css"
import "./globals.css"

export const metadata: Metadata = {
  title: "Paperclip",
  description: "AI agent collaboration platform",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <Theme appearance="dark" accentColor="iris" grayColor="slate" radius="medium" scaling="100%">
          {children}
        </Theme>
      </body>
    </html>
  )
}
