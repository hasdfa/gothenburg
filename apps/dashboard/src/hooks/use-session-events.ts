"use client"

import { useEffect, useState, useCallback } from "react"
import { API, type SessionEvent } from "@gothenburg/protocol"

const MAX_EVENTS = 5000

export function useSessionEventStream(sessionId: string | undefined) {
  const [events, setEvents] = useState<SessionEvent[]>([])
  const [isConnected, setIsConnected] = useState(false)

  useEffect(() => {
    if (!sessionId) return

    const url = API.sessions.eventStream.path.replace(":id", sessionId)
    const es = new EventSource(url)

    es.onopen = () => setIsConnected(true)
    es.onmessage = (msg) => {
      try {
        const event: SessionEvent = JSON.parse(msg.data)
        setEvents((prev) => {
          const next = [...prev, event]
          // Cap at MAX_EVENTS to prevent unbounded memory growth
          return next.length > MAX_EVENTS ? next.slice(-MAX_EVENTS) : next
        })
      } catch {
        // Ignore malformed messages (heartbeats, non-JSON payloads)
      }
    }
    es.onerror = () => {
      setIsConnected(false)
      // Close on terminal errors to prevent infinite reconnect loops
      if (es.readyState === EventSource.CLOSED) {
        es.close()
      }
    }

    return () => {
      es.close()
      setIsConnected(false)
    }
  }, [sessionId])

  const clearEvents = useCallback(() => setEvents([]), [])

  return { events, isConnected, clearEvents }
}
