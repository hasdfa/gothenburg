"use client"

import Link from "next/link"
import { Flex, Text } from "@radix-ui/themes"
import { ChevronRight } from "lucide-react"

interface BreadcrumbItem {
  label: string
  href?: string
}

export function Breadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  return (
    <Flex align="center" gap="1" mb="1">
      {items.map((item, i) => (
        <Flex key={i} align="center" gap="1">
          {i > 0 && <ChevronRight size={12} style={{ color: "var(--gray-8)" }} />}
          {item.href && i < items.length - 1 ? (
            <Link href={item.href} style={{ textDecoration: "none" }}>
              <Text size="1" color="gray" style={{ cursor: "pointer" }} className="breadcrumb-link">
                {item.label}
              </Text>
            </Link>
          ) : (
            <Text size="1" color="gray">
              {item.label}
            </Text>
          )}
        </Flex>
      ))}
    </Flex>
  )
}
