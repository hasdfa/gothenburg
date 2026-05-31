import type { DB } from "../db/schema.js"
import type { AutonomyMode } from "@gothenburg/protocol"

const MODES: ReadonlyArray<AutonomyMode> = ["gated", "auto-merge", "autopilot"]
const normalize = (m: unknown): AutonomyMode =>
  MODES.includes(m as AutonomyMode) ? (m as AutonomyMode) : "gated"

export const companySettingsRepo = (db: DB) => ({
  /** The company's default autonomy mode (used when an issue has no label). */
  getAutonomyMode(companyId: string): AutonomyMode {
    const row = db
      .prepare("SELECT autonomy_mode FROM company_settings WHERE company_id = ?")
      .get(companyId) as { autonomy_mode?: string } | undefined
    return normalize(row?.autonomy_mode)
  },
  setAutonomyMode(companyId: string, mode: AutonomyMode): AutonomyMode {
    const value = normalize(mode)
    db.prepare(
      `INSERT INTO company_settings (company_id, autonomy_mode) VALUES (?, ?)
       ON CONFLICT(company_id) DO UPDATE SET autonomy_mode = excluded.autonomy_mode`
    ).run(companyId, value)
    return value
  },
})
