import type { Metadata } from "next"
import { Sora, Source_Sans_3 } from "next/font/google"
import "./globals.css"

const display = Sora({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["400", "600", "700"],
})

const body = Source_Sans_3({
  variable: "--font-body",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
})

export const metadata: Metadata = {
  title: "Mesa Workspace Demo",
  description: "Watch multiple agents read, write, branch, and merge through Mesa.",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  )
}
