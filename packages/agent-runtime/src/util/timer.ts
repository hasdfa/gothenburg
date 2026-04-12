// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Simple elapsed-time tracker
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export function createTimer() {
  const start = Date.now()
  return {
    /** Milliseconds since timer was created */
    elapsed: () => Date.now() - start,
    /** Current timestamp */
    now: () => Date.now(),
  }
}
