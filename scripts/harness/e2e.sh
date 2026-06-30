#!/usr/bin/env bash
# Generic, task-agnostic end-to-end harness for Paperclip. Works for ANY goal
# (not Shopify-specific): it seeds a company + Codex team + one goal, starts the
# full stack (backend API + Next.js dashboard), then drives the whole loop via
# the API — decompose → approve → auto-handle any human tasks → execute →
# verify — and asserts a coherent terminal state (no silent stalls). Leaves the
# stack running so you can watch/record the UI.
#
# Usage:  scripts/harness/e2e.sh ["<goal text>"]
# Env:    GOAL, KEEP_UP=1 (default; leave servers running), BROWSER=1 (default)
set -uo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
API=3001 ; WEB=5900
STATE=/tmp/paperclip-e2e
DB="$STATE/db.sqlite" ; WS="$STATE/ws" ; PROFILES="$STATE/profiles"
GOAL="${1:-${GOAL:-}}"
BROWSER="${BROWSER:-1}"
TSX="$(/usr/bin/find "$REPO" -path '*/node_modules/.bin/tsx' 2>/dev/null | head -1)"
H_JSON='Content-Type: application/json'
B="http://localhost:$API"

say(){ printf '\n\033[1m── %s ──\033[0m\n' "$*"; }
jq_node(){ node -e 'let b="";process.stdin.on("data",c=>b+=c);process.stdin.on("end",()=>{const d=JSON.parse(b);'"$1"'})'; }

say "RESET (from scratch)"
lsof -ti:$API 2>/dev/null | xargs kill -9 2>/dev/null
lsof -ti:$WEB 2>/dev/null | xargs kill -9 2>/dev/null
sleep 1
rm -rf "$STATE"; mkdir -p "$WS" "$PROFILES"

say "SEED"
SEED=$(DB_PATH="$DB" ${GOAL:+GOAL="$GOAL"} "$TSX" "$REPO/scripts/harness/seed-generic.mts")
echo "$SEED"
CID=$(echo "$SEED"  | jq_node 'console.log(d.companyId)')
SLUG=$(echo "$SEED" | jq_node 'console.log(d.slug)')
CEO=$(echo "$SEED"  | jq_node 'console.log(d.ceoId)')
ISSUE=$(echo "$SEED"| jq_node 'console.log(d.issueId)')
HDR="X-Paperclip-Company: $CID"

say "START STACK (api :$API, web :$WEB)"
SECRET=$(node -e 'console.log(require("crypto").randomBytes(32).toString("base64"))')
( cd "$REPO/apps/backend" && PORT=$API PAPERCLIP_DB_PATH="$DB" PAPERCLIP_WORKSPACE_ROOT="$WS" \
   PAPERCLIP_INTERNAL_API_BASE="http://localhost:$API/api" \
   ${BROWSER:+PAPERCLIP_BROWSER_ENABLED=$BROWSER} STEEL_MODE=force \
   BROWSER_PROFILE_ROOT="$PROFILES" PAPERCLIP_SECRET_KEY="$SECRET" PAPERCLIP_MAX_CONCURRENCY=2 \
   "$TSX" src/main.ts >"$STATE/backend.log" 2>&1 & )
( cd "$REPO/apps/dashboard" && PORT=$WEB pnpm -s exec next dev --port $WEB >"$STATE/dashboard.log" 2>&1 & )
for i in $(seq 1 60); do curl -fsS -m2 "$B/health" >/dev/null 2>&1 && break; sleep 1; done
echo "backend: $(curl -s -m3 $B/health)  | dashboard: http://localhost:$WEB/$SLUG/issues"

say "DECOMPOSE (orchestrator proposes a plan)"
curl -s -X POST "$B/api/orchestrations" -H "$HDR" -H "$H_JSON" -d "{\"rootIssueId\":\"$ISSUE\"}" >/dev/null
curl -s -X POST "$B/api/orchestrations/$ISSUE/plan" -H "$HDR" -H "$H_JSON" -d '{}' >/dev/null
PLAN=""
for i in $(seq 1 50); do
  PLAN=$(curl -s "$B/api/plan-proposals?status=pending" -H "$HDR" | jq_node 'console.log(d[0]?d[0].id:"")')
  [ -n "$PLAN" ] && break
  # reset-and-retry if the orchestrator landed in an error state
  ST=$(curl -s "$B/api/agents/$CEO" -H "$HDR" | jq_node 'console.log(d.status)')
  if [ "$ST" = "error" ]; then
    curl -s -X POST "$B/api/agents/$CEO/resume" -H "$HDR" >/dev/null 2>&1
    curl -s -X PATCH "$B/api/issues/$ISSUE" -H "$HDR" -H "$H_JSON" -d '{"status":"todo"}' >/dev/null
    sleep 1; curl -s -X POST "$B/api/orchestrations/$ISSUE/plan" -H "$HDR" -H "$H_JSON" -d '{}' >/dev/null
  fi
  sleep 8
done
[ -z "$PLAN" ] && { echo "❌ no plan produced"; exit 1; }
echo "plan: $PLAN"
curl -s "$B/api/plan-proposals/$PLAN" -H "$HDR" | jq_node 'console.log("  deliverables:",(d.deliverables||[]).length,"| nodes:",d.nodes.length,"| requiredFromUser:",(d.requiredFromUser||[]).length)'

say "APPROVE"
curl -s -X POST "$B/api/plan-proposals/$PLAN/approve" -H "$HDR" -H "$H_JSON" -d '{}' >/dev/null

say "AUTO-HANDLE ANY HUMAN TASKS (generic: proceed with sensible defaults)"
curl -s "$B/api/issues?parentId=$ISSUE" -H "$HDR" | jq_node '
  for(const i of d){ if(i.assigneeIds.includes("human-board") && i.status!=="done") console.log(i.id) }
' | while read -r HID; do
  [ -z "$HID" ] && continue
  curl -s -X POST "$B/api/issues/$HID/messages" -H "$HDR" -H "$H_JSON" \
    -d '{"authorId":"human-board","authorType":"human","content":"Proceed autonomously using your best judgment and sensible defaults. No external credentials, accounts, or real spend are required for this task — team may choose defaults."}' >/dev/null
  curl -s -X PATCH "$B/api/issues/$HID" -H "$HDR" -H "$H_JSON" -d '{"status":"done"}' >/dev/null
  echo "  answered + closed human task $HID"
done
curl -s -X POST "$B/api/orchestrations" -H "$HDR" -H "$H_JSON" -d "{\"rootIssueId\":\"$ISSUE\"}" >/dev/null

say "EXECUTE + monitor (until idle)"
for i in $(seq 1 80); do
  L=$(curl -s "$B/api/orchestrations/$ISSUE" -H "$HDR" | jq_node 'console.log(`${JSON.stringify(d.byStatus)} inFlight=${d.inFlight} blocked=${d.blocked} tools=${d.effort.toolCalls}`)')
  echo "[$i] $L"
  echo "$L" | grep -q 'inFlight=0' && break
  sleep 25
done

say "ASSERT"
curl -s "$B/api/issues?parentId=$ISSUE" -H "$HDR" > "$STATE/subs.json"
PLAN_JSON=$(curl -s "$B/api/plan-proposals/$PLAN" -H "$HDR")
ROOT_JSON=$(curl -s "$B/api/issues/$ISSUE" -H "$HDR")
MERGE=$(curl -s "$B/api/merge-proposals?rootIssueId=$ISSUE" -H "$HDR")
node - "$STATE/subs.json" <<NODE
const fs=require("fs")
const subs=JSON.parse(fs.readFileSync(process.argv[1]))
const plan=$PLAN_JSON, root=$ROOT_JSON
let ok=true, fails=[]
// 1) plan carried deliverables
if(!(plan.deliverables||[]).length){ ok=false; fails.push("plan had no deliverables") }
// 2) no sub-task left silently mid-flight (every card terminal or escalated to human-board)
const stuck=subs.filter(i=>["in_progress","in_review"].includes(i.status))
if(stuck.length){ ok=false; fails.push("stuck cards: "+stuck.map(i=>i.identifier+":"+i.status).join(",")) }
// 3) coherent terminal: every card is done OR escalated (todo+human-board)
const bad=subs.filter(i=>!(i.status==="done"||i.status==="cancelled"||(i.status==="todo"&&i.assigneeIds.includes("human-board"))))
if(bad.length){ ok=false; fails.push("incoherent cards: "+bad.map(i=>i.identifier+":"+i.status).join(",")) }
const done=subs.filter(i=>i.status==="done").length
const escalated=subs.filter(i=>i.status==="todo"&&i.assigneeIds.includes("human-board"))
console.log("  sub-tasks:", subs.length, "| done:", done, "| escalated:", escalated.length)
console.log("  root:", root.status, "| deliverables:", (plan.deliverables||[]).length)
if(escalated.length) console.log("  escalated (acceptance gate / human input):", escalated.map(i=>i.identifier).join(","))
console.log(ok ? "\n✅ E2E PASS — coherent terminal state, no silent stalls" : "\n❌ E2E FAIL: "+fails.join("; "))
process.exit(ok?0:1)
NODE
RC=$?
echo
echo "Dashboard (UI): http://localhost:$WEB/$SLUG/issues   (state: $STATE)"
exit $RC
