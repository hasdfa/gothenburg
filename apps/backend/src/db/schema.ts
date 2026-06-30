import Database from "better-sqlite3"
import { mkdirSync } from "node:fs"
import { dirname } from "node:path"

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  mission TEXT,
  logo_url TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_configurations (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  registry_agent_id TEXT NOT NULL,
  registry_version TEXT NOT NULL,
  distribution_json TEXT NOT NULL,
  auth_method_id TEXT,
  env_overrides_json TEXT NOT NULL DEFAULT '{}',
  args_overrides_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_configurations_company ON agent_configurations(company_id);

CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  role_prompt TEXT NOT NULL DEFAULT '',
  agent_configuration_id TEXT REFERENCES agent_configurations(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'idle',
  avatar_letter TEXT NOT NULL,
  reports_to TEXT REFERENCES agents(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agents_company ON agents(company_id);
CREATE INDEX IF NOT EXISTS idx_agents_reports_to ON agents(reports_to);

CREATE TABLE IF NOT EXISTS mcp_servers (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  command TEXT NOT NULL,
  args_json TEXT NOT NULL DEFAULT '[]',
  env_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mcp_servers_agent ON mcp_servers(agent_id);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (company_id, slug)
);
CREATE INDEX IF NOT EXISTS idx_projects_company ON projects(company_id);

CREATE TABLE IF NOT EXISTS issues (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  identifier TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'backlog',
  priority TEXT NOT NULL DEFAULT 'medium',
  rank REAL NOT NULL DEFAULT 0,
  assignee_ids_json TEXT NOT NULL DEFAULT '[]',
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  parent_id TEXT REFERENCES issues(id) ON DELETE SET NULL,
  labels_json TEXT NOT NULL DEFAULT '[]',
  estimate INTEGER,
  due_date TEXT,
  started_at TEXT,
  completed_at TEXT,
  cancelled_at TEXT,
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_issues_company ON issues(company_id);
CREATE INDEX IF NOT EXISTS idx_issues_status ON issues(company_id, status);
CREATE INDEX IF NOT EXISTS idx_issues_priority ON issues(company_id, priority);

CREATE TABLE IF NOT EXISTS issue_relations (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  source_issue_id TEXT NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  target_issue_id TEXT NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (source_issue_id, target_issue_id, type)
);
CREATE INDEX IF NOT EXISTS idx_issue_relations_company ON issue_relations(company_id);
CREATE INDEX IF NOT EXISTS idx_issue_relations_source ON issue_relations(source_issue_id);
CREATE INDEX IF NOT EXISTS idx_issue_relations_target ON issue_relations(target_issue_id);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  issue_id TEXT NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL,
  author_type TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  blocks_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_issue ON messages(issue_id);

CREATE TABLE IF NOT EXISTS tool_calls (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  input_json TEXT NOT NULL DEFAULT 'null',
  output_json TEXT NOT NULL DEFAULT 'null',
  duration_ms INTEGER NOT NULL DEFAULT 0,
  success INTEGER NOT NULL DEFAULT 1,
  error TEXT,
  timestamp TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tool_calls_message ON tool_calls(message_id);

CREATE TABLE IF NOT EXISTS goals (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  scope TEXT NOT NULL DEFAULT 'company',
  status TEXT NOT NULL DEFAULT 'active',
  owner_id TEXT REFERENCES agents(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_goals_company ON goals(company_id);

CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  issue_id TEXT NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'running',
  stop_reason TEXT,
  acp_session_id TEXT,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  tool_call_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT
);
CREATE INDEX IF NOT EXISTS idx_runs_agent ON runs(agent_id);
CREATE INDEX IF NOT EXISTS idx_runs_issue ON runs(issue_id);
-- Used by findResumableSession; partial so it stays small (only completed runs with a session)
CREATE INDEX IF NOT EXISTS idx_runs_resumable
  ON runs(agent_id, issue_id, ended_at DESC)
  WHERE status = 'completed' AND acp_session_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS run_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_run_events_run ON run_events(run_id);

CREATE TABLE IF NOT EXISTS hire_proposals (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  proposed_by_agent_id TEXT REFERENCES agents(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  role_prompt TEXT NOT NULL DEFAULT '',
  agent_configuration_id TEXT REFERENCES agent_configurations(id) ON DELETE SET NULL,
  reports_to TEXT REFERENCES agents(id) ON DELETE SET NULL,
  rationale TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  decided_at TEXT,
  decided_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_hire_proposals_company_status ON hire_proposals(company_id, status);

CREATE TABLE IF NOT EXISTS plan_proposals (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  root_issue_id TEXT NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  proposed_by_agent_id TEXT REFERENCES agents(id) ON DELETE SET NULL,
  nodes_json TEXT NOT NULL DEFAULT '[]',
  edges_json TEXT NOT NULL DEFAULT '[]',
  required_from_user_json TEXT NOT NULL DEFAULT '[]',
  deliverables_json TEXT NOT NULL DEFAULT '[]',
  rationale TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  rejection_note TEXT,
  created_at TEXT NOT NULL,
  decided_at TEXT,
  decided_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_plan_proposals_company_status ON plan_proposals(company_id, status);
CREATE INDEX IF NOT EXISTS idx_plan_proposals_root ON plan_proposals(root_issue_id);

CREATE TABLE IF NOT EXISTS company_secrets (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value_enc TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'secret',
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (company_id, key)
);

CREATE TABLE IF NOT EXISTS company_settings (
  company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  autonomy_mode TEXT NOT NULL DEFAULT 'gated'
);

CREATE TABLE IF NOT EXISTS merge_proposals (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  root_issue_id TEXT NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  proposed_by_agent_id TEXT REFERENCES agents(id) ON DELETE SET NULL,
  summary TEXT NOT NULL DEFAULT '',
  child_issue_ids_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending',
  rejection_note TEXT,
  created_at TEXT NOT NULL,
  decided_at TEXT,
  decided_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_merge_proposals_company_status ON merge_proposals(company_id, status);
CREATE INDEX IF NOT EXISTS idx_merge_proposals_root ON merge_proposals(root_issue_id);

CREATE TABLE IF NOT EXISTS activity_entries (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL,
  actor_type TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  target_name TEXT,
  timestamp TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activity_company ON activity_entries(company_id);
CREATE INDEX IF NOT EXISTS idx_activity_timestamp ON activity_entries(timestamp);
`

export type DB = ReturnType<typeof openDatabase>

function tryAddColumn(db: Database.Database, table: string, columnDef: string) {
  try {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${columnDef}`)
  } catch (err) {
    // Already exists — fine
  }
}

function backfillIssueRanks(db: Database.Database) {
  const rows = db
    .prepare(
      `SELECT id, company_id, status
       FROM issues
       WHERE rank = 0
       ORDER BY company_id, status, created_at ASC, identifier ASC`
    )
    .all() as Array<{ id: string; company_id: string; status: string }>
  if (rows.length === 0) return

  const update = db.prepare("UPDATE issues SET rank = ? WHERE id = ?")
  const counters = new Map<string, number>()
  const run = db.transaction(() => {
    for (const row of rows) {
      const key = `${row.company_id}:${row.status}`
      const next = (counters.get(key) ?? 0) + 1
      counters.set(key, next)
      update.run(next * 1000, row.id)
    }
  })
  run()
}

export function openDatabase(filePath: string) {
  mkdirSync(dirname(filePath), { recursive: true })
  const db = new Database(filePath)
  db.pragma("journal_mode = WAL")
  db.pragma("foreign_keys = ON")
  db.exec(SCHEMA_SQL)
  // Light-weight migrations for fields added after the initial schema:
  tryAddColumn(db, "messages", "blocks_json TEXT NOT NULL DEFAULT '[]'")
  tryAddColumn(db, "issues", "assignee_ids_json TEXT NOT NULL DEFAULT '[]'")
  tryAddColumn(db, "issues", "rank REAL NOT NULL DEFAULT 0")
  tryAddColumn(db, "issues", "estimate INTEGER")
  tryAddColumn(db, "issues", "due_date TEXT")
  tryAddColumn(db, "issues", "started_at TEXT")
  tryAddColumn(db, "issues", "completed_at TEXT")
  tryAddColumn(db, "issues", "cancelled_at TEXT")
  tryAddColumn(db, "issues", "archived_at TEXT")
  // Intake brief on a plan proposal: what the agent needs from the human, and
  // the deliverables the human expects.
  tryAddColumn(db, "plan_proposals", "required_from_user_json TEXT NOT NULL DEFAULT '[]'")
  tryAddColumn(db, "plan_proposals", "deliverables_json TEXT NOT NULL DEFAULT '[]'")
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_issues_rank ON issues(company_id, status, rank);
    CREATE INDEX IF NOT EXISTS idx_issues_archived ON issues(company_id, archived_at);
    CREATE INDEX IF NOT EXISTS idx_issues_due_date ON issues(company_id, due_date);
  `)
  // Backfill: copy any pre-existing single-assignee value into the array
  // column. Idempotent — only updates rows where the array is still empty.
  try {
    db.exec(`
      UPDATE issues
      SET assignee_ids_json = json_array(assignee_id)
      WHERE assignee_id IS NOT NULL AND assignee_ids_json IN ('[]', '')
    `)
  } catch {
    // assignee_id column may already be gone on a fresh DB — ignore
  }
  backfillIssueRanks(db)
  return db
}
