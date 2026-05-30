"use client"

import { useEffect, useRef } from "react"

type Handler = (e: KeyboardEvent) => void

type Shortcut = {
  /** A single character (case-sensitive) or special key like "Enter", "Escape", "?", "/", "1"-"9". */
  key: string
  meta?: boolean
  shift?: boolean
  alt?: boolean
  /** If true, fires even while focus is in an input/textarea/contenteditable. */
  allowInInputs?: boolean
  handler: Handler
}

const isInputTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    target.isContentEditable ||
    target.getAttribute("role") === "textbox"
  )
}

/**
 * Bind keyboard shortcuts for a page. Pass `enabled: false` to disable
 * temporarily (e.g. while a dialog is open and consuming input).
 *
 * `shortcuts` is held in a ref and read on each keydown, so callers can pass
 * a fresh array literal each render without re-binding the listener.
 */
export function useKeyboardShortcuts(shortcuts: Shortcut[], enabled = true): void {
  const shortcutsRef = useRef(shortcuts)
  shortcutsRef.current = shortcuts

  useEffect(() => {
    if (!enabled) return
    const onKeyDown = (e: KeyboardEvent) => {
      const inInput = isInputTarget(e.target)
      for (const s of shortcutsRef.current) {
        if (s.key !== e.key) continue
        if (Boolean(s.meta) !== (e.metaKey || e.ctrlKey)) continue
        if (Boolean(s.shift) !== e.shiftKey) continue
        if (Boolean(s.alt) !== e.altKey) continue
        if (inInput && !s.allowInInputs) continue
        s.handler(e)
        return
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [enabled])
}
