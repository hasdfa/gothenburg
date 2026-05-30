/**
 * Compact relative time string ("just now", "5m ago", "3h ago", "2d ago"),
 * falling back to the locale date for anything older than a week.
 * Returns the input unchanged if it can't be parsed.
 */
export function formatRelative(iso: string): string {
  const then = new Date(iso).getTime()
  const diff = Date.now() - then
  if (Number.isNaN(diff)) return iso
  const sec = Math.round(diff / 1000)
  if (sec < 60) return sec < 5 ? "just now" : `${sec}s ago`
  const min = Math.round(sec / 60)
  if (min < 60) return `${min}m ago`
  const hr = Math.round(min / 60)
  if (hr < 24) return `${hr}h ago`
  const day = Math.round(hr / 24)
  if (day < 7) return `${day}d ago`
  return new Date(iso).toLocaleDateString()
}
