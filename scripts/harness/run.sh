#!/usr/bin/env bash
# From-scratch, re-runnable E2E harness for the browser actuator.
# Resets all state, seeds one agent + a real browser task, runs it through the
# platform (agent drives the browser via Steel), and checks the desired output.
set -uo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
PORT=3017
STATE=/tmp/paperclip-harness
DB="$STATE/db.sqlite"; WS="$STATE/ws"; PROFILES="$STATE/profiles"; LOG="$STATE/backend.log"

echo "── RESET (from scratch) ──"
lsof -ti:$PORT | xargs kill -9 2>/dev/null
rm -rf "$STATE"; mkdir -p "$WS" "$PROFILES"

echo "── INITIAL TEST ──"
echo "  Agent 'Scout' must open https://example.com via its browser tool (Steel cloud) and write the H1 to result.txt"
echo "── DESIRED OUTPUT: result.txt contains 'Example Domain' ──"

cd "$REPO/apps/backend"
SEED=$(DB_PATH="$DB" pnpm -s exec tsx "$REPO/scripts/harness/seed.mts")
rd(){ node -e 'let b="";process.stdin.on("data",c=>b+=c);process.stdin.on("end",()=>console.log(JSON.parse(b)[process.argv[1]]))' "$1"; }
CID=$(rd companyId <<<"$SEED"); AGENT=$(rd agentId <<<"$SEED"); ISSUE=$(rd issueId <<<"$SEED")

PORT=$PORT PAPERCLIP_DB_PATH="$DB" PAPERCLIP_WORKSPACE_ROOT="$WS" PAPERCLIP_INTERNAL_API_BASE=http://localhost:$PORT/api \
  PAPERCLIP_BROWSER_ENABLED=1 STEEL_MODE=force BROWSER_PROFILE_ROOT="$PROFILES" \
  pnpm -s exec tsx src/main.ts >"$LOG" 2>&1 &
SRV=$!
until curl -fsS -m3 http://localhost:$PORT/health >/dev/null 2>&1; do sleep 1; done

echo "── RUN (agent does it) ──"
H="X-Paperclip-Company: $CID"; B=http://localhost:$PORT
RUN=$(curl -s -X POST $B/api/agents/$AGENT/runs -H "$H" -H 'Content-Type: application/json' -d "{\"issueId\":\"$ISSUE\"}" | rd id)
echo "  run: $RUN"
for i in $(seq 1 60); do
  ST=$(curl -s $B/api/runs/$RUN -H "$H" | rd status)
  [ "$ST" != "running" ] && break
  sleep 3
done
echo "  run status: $ST"

echo "── AGENT OUTPUT ──"
curl -s "$B/api/issues/$ISSUE/messages" -H "$H" | node -e 'let b="";process.stdin.on("data",c=>b+=c);process.stdin.on("end",()=>{for(const m of JSON.parse(b)){if(m.authorType==="agent")console.log("  "+(m.content||"").replace(/\s+/g," ").trim().slice(0,200))}})'

RESULT_FILE=$(find "$WS" -name result.txt | head -1)
echo "── result.txt ──"; [ -n "$RESULT_FILE" ] && cat "$RESULT_FILE" || echo "  (not created)"
echo "── browser/steel errors (if any) ──"; grep -iE "steel|browser|ERR_|net::" "$LOG" | tail -5

echo "── RESULT ──"
if [ -n "$RESULT_FILE" ] && grep -qi "example domain" "$RESULT_FILE"; then echo "  ✅ PASS"; else echo "  ❌ FAIL"; fi
kill $SRV 2>/dev/null
