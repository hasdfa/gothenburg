"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Button, Card, Flex, Heading, Text, TextArea, TextField } from "@radix-ui/themes"
import { api, setCompanyId } from "../../lib/api"
import { writeLastCompanySlug } from "../../lib/activeCompany"
import styles from "./page.module.css"

export default function NewCompanyPage() {
  const router = useRouter()
  const [name, setName] = useState("")
  const [slug, setSlug] = useState("")
  const [mission, setMission] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Onboarding shouldn't carry over a stale active-company header.
  useEffect(() => {
    setCompanyId(null)
  }, [])

  const onSubmit = async () => {
    if (!name.trim()) {
      setError("Name is required")
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const created = await api.companies.create({
        name: name.trim(),
        slug: slug.trim() || undefined,
        mission: mission.trim() || undefined,
      })
      writeLastCompanySlug(created.slug)
      router.push(`/${created.slug}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setSubmitting(false)
    }
  }

  return (
    <div className={styles.page}>
      <Card className={styles.card}>
        <Flex direction="column" gap="4">
          <Heading size="5">New company</Heading>
          <Text size="2" color="gray">
            Each company is an isolated workspace: its own agents, issues, and runs.
          </Text>

          <label>
            <Text size="2" weight="medium" mb="1" as="p">Name</Text>
            <TextField.Root
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="AI Research Labs"
              autoFocus
            />
          </label>

          <label>
            <Text size="2" weight="medium" mb="1" as="p">Slug (optional)</Text>
            <TextField.Root
              value={slug}
              onChange={(e) => setSlug(e.target.value.toUpperCase())}
              placeholder="AIR"
            />
            <Text size="1" color="gray" mt="1" as="p">
              Used in URLs: /SLUG/issues. Auto-generated from the name if you leave it blank.
            </Text>
          </label>

          <label>
            <Text size="2" weight="medium" mb="1" as="p">Mission (optional)</Text>
            <TextArea
              value={mission}
              onChange={(e) => setMission(e.target.value)}
              placeholder="Build cutting-edge AI solutions"
              rows={3}
            />
          </label>

          {error && (
            <Text size="2" color="red">{error}</Text>
          )}

          <Flex justify="end" gap="2">
            <Button onClick={onSubmit} disabled={submitting}>
              {submitting ? "Creating…" : "Create company"}
            </Button>
          </Flex>
        </Flex>
      </Card>
    </div>
  )
}
