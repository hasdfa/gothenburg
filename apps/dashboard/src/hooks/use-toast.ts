"use client"

import { useCallback } from "react"

type ToastType = "success" | "error" | "info"

export function useToast() {
  const toast = useCallback((message: string, type?: ToastType) => {
    // Minimal stub - logs to console for now
    console.log(`[toast:${type ?? "info"}] ${message}`)
  }, [])

  return { toast }
}
