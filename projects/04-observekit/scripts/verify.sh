#!/usr/bin/env bash
# ObserveKit End-to-End Verification Script
# Tests: metrics in Prometheus, traces in Tempo, Grafana datasource health, alert firing
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

# Load environment variables
if [ -f "$PROJECT_DIR/.env" ]; then
  # shellcheck disable=SC1090
  source "$PROJECT_DIR/.env"
fi

# Configuration (alt ports)
APP_URL="http://localhost:38080"
PROMETHEUS_URL="http://localhost:39090"
GRAFANA_URL="http://localhost:33000"
TEMPO_URL="http://localhost:33200"
# Load .env (the same file docker compose uses) so verify creds match Grafana's.
_ENV_FILE="$(cd "$(dirname "$0")/.." && pwd)/.env"
if [ -f "$_ENV_FILE" ]; then set -a; . "$_ENV_FILE"; set +a; fi
GF_USER="${GF_SECURITY_ADMIN_USER:-admin}"
GF_PASS="${GF_SECURITY_ADMIN_PASSWORD:-}"
if [ -z "$GF_PASS" ] || [ "$GF_PASS" = "CHANGE_ME_set_a_strong_password" ]; then
  echo "ERROR: GF_SECURITY_ADMIN_PASSWORD is not set. Copy .env.example to .env and set a real password before running." >&2
  exit 2
fi

# Counters
PASS=0
FAIL=0

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log_pass() { echo -e "  ${GREEN}[PASS]${NC} $1"; PASS=$((PASS + 1)); }
log_fail() { echo -e "  ${RED}[FAIL]${NC} $1"; FAIL=$((FAIL + 1)); }
log_info() { echo -e "  ${YELLOW}[INFO]${NC} $1"; }

wait_for_url() {
  local url="$1"
  local name="$2"
  local max_attempts="${3:-30}"
  local attempt=0

  log_info "Waiting for $name at $url ..."
  while [ "$attempt" -lt "$max_attempts" ]; do
    if curl -sf "$url" -o /dev/null 2>/dev/null; then
      log_info "$name is ready"
      return 0
    fi
    attempt=$((attempt + 1))
    sleep 3
  done
  log_info "$name failed to become ready after $((max_attempts * 3))s"
  return 1
}

pyjson() {
  # Helper: pipe JSON to python3, extract value safely
  python3 -c "$1" 2>/dev/null || echo ""
}

echo ""
echo "============================================================"
echo "  ObserveKit E2E Verification"
echo "  $(date)"
echo "============================================================"
echo ""

# ─── Step 1: Start the stack ────────────────────────────────────────────────
echo ">>> STEP 1: Starting docker compose stack..."
cd "$PROJECT_DIR"
docker compose up -d --build 2>&1 | tail -20 || true

echo ""
log_info "Waiting for services to become healthy..."

# Wait for each service (suppress failures from wait_for_url)
wait_for_url "http://localhost:34133/" "otel-collector" 30 || log_info "OTel Collector health endpoint not on 34133 yet (proceeding)"
wait_for_url "$APP_URL/health" "app" 40 || { echo "App never became ready, aborting"; docker compose down -v; exit 1; }
wait_for_url "$PROMETHEUS_URL/-/healthy" "prometheus" 30 || { echo "Prometheus never became ready, aborting"; docker compose down -v; exit 1; }
wait_for_url "$GRAFANA_URL/api/health" "grafana" 40 || { echo "Grafana never became ready, aborting"; docker compose down -v; exit 1; }
wait_for_url "$TEMPO_URL/ready" "tempo" 40 || log_info "Tempo not fully ready, proceeding anyway"

echo ""

# ─── Step 2: Generate synthetic traffic ─────────────────────────────────────
echo ">>> STEP 2: Generating synthetic traffic..."

log_info "Sending 20 requests to / and /work..."
for i in $(seq 1 20); do
  curl -sf "$APP_URL/" -o /dev/null 2>/dev/null || true
  curl -sf "$APP_URL/work" -o /dev/null 2>/dev/null || true
done

log_info "Sending 30 requests to /error (to trigger alert)..."
for i in $(seq 1 30); do
  curl -sf "$APP_URL/error" -o /dev/null 2>/dev/null || true
done

log_info "Sending additional mixed traffic..."
for i in $(seq 1 10); do
  curl -sf "$APP_URL/" -o /dev/null 2>/dev/null || true
  curl -sf "$APP_URL/work" -o /dev/null 2>/dev/null || true
  curl -sf "$APP_URL/error" -o /dev/null 2>/dev/null || true
done

log_info "Traffic generation complete. Waiting 20s for metrics to be scraped..."
sleep 20

echo ""

# ─── Step 3: Assert Prometheus has app metrics ──────────────────────────────
echo ">>> STEP 3: Asserting Prometheus metrics..."

METRIC_RESULT=$(curl -sf "$PROMETHEUS_URL/api/v1/query?query=sum(observekit_http_requests_total)" 2>/dev/null || echo '{}')
METRIC_VALUE=$(echo "$METRIC_RESULT" | pyjson "
import sys, json
try:
    data = json.load(sys.stdin)
    results = data.get('data', {}).get('result', [])
    print(results[0]['value'][1] if results else '0')
except: print('0')
")
METRIC_VALUE="${METRIC_VALUE:-0}"

echo "  Metric observekit_http_requests_total = $METRIC_VALUE"
if python3 -c "import sys; v=float('${METRIC_VALUE}'); sys.exit(0 if v > 0 else 1)" 2>/dev/null; then
  log_pass "observekit_http_requests_total exists and > 0 (value: $METRIC_VALUE)"
else
  log_fail "observekit_http_requests_total is 0 or missing (got: $METRIC_VALUE)"
fi

ERROR_RESULT=$(curl -sf "$PROMETHEUS_URL/api/v1/query?query=sum(observekit_http_errors_total)" 2>/dev/null || echo '{}')
ERROR_VALUE=$(echo "$ERROR_RESULT" | pyjson "
import sys, json
try:
    data = json.load(sys.stdin)
    results = data.get('data', {}).get('result', [])
    print(results[0]['value'][1] if results else '0')
except: print('0')
")
ERROR_VALUE="${ERROR_VALUE:-0}"

echo "  Metric observekit_http_errors_total = $ERROR_VALUE"
if python3 -c "import sys; v=float('${ERROR_VALUE}'); sys.exit(0 if v > 0 else 1)" 2>/dev/null; then
  log_pass "observekit_http_errors_total exists and > 0 (value: $ERROR_VALUE)"
else
  log_fail "observekit_http_errors_total is 0 or missing (got: $ERROR_VALUE)"
fi

echo ""

# ─── Step 4: Assert Tempo has traces ────────────────────────────────────────
echo ">>> STEP 4: Asserting Tempo traces..."

# Strict: require Tempo's own search to return >=1 trace for the service.
# Tempo's ingester can lag, so poll up to ~60s — but the ONLY accepted signal
# is a real queryable trace (no "tags exist" or "collector sent spans" fallbacks).
TRACE_COUNT=0
TEMPO_WAITED=0
while [ "$TEMPO_WAITED" -lt 60 ]; do
  TEMPO_SEARCH=$(curl -sf "$TEMPO_URL/api/search?q=%7B%7D&limit=5" 2>/dev/null || echo '{}')
  TRACE_COUNT=$(echo "$TEMPO_SEARCH" | pyjson "
import sys, json
try:
    data = json.load(sys.stdin)
    print(len(data.get('traces', [])))
except: print('0')
")
  TRACE_COUNT="${TRACE_COUNT:-0}"
  if python3 -c "import sys; sys.exit(0 if int('${TRACE_COUNT}') > 0 else 1)" 2>/dev/null; then
    break
  fi
  echo "  Tempo search returned 0 traces at ${TEMPO_WAITED}s; waiting..."
  sleep 10
  TEMPO_WAITED=$((TEMPO_WAITED + 10))
done

echo "  Traces found in Tempo (via search): $TRACE_COUNT"
if python3 -c "import sys; sys.exit(0 if int('${TRACE_COUNT}') > 0 else 1)" 2>/dev/null; then
  log_pass "Tempo search returned $TRACE_COUNT queryable trace(s) for the service"
else
  log_fail "Tempo search returned 0 traces within 60s (traces not queryable in Tempo)"
fi

echo ""

# ─── Step 5: Assert Grafana datasources are healthy ─────────────────────────
echo ">>> STEP 5: Asserting Grafana datasource health..."

GF_AUTH="$GF_USER:$GF_PASS"

DS_LIST=$(curl -sf -u "$GF_AUTH" "$GRAFANA_URL/api/datasources" 2>/dev/null || echo '[]')
DS_COUNT=$(echo "$DS_LIST" | pyjson "
import sys, json
try:
    data = json.load(sys.stdin)
    print(len(data))
except: print('0')
")
DS_COUNT="${DS_COUNT:-0}"

echo "  Grafana datasources configured: $DS_COUNT"
if python3 -c "import sys; sys.exit(0 if int('${DS_COUNT}') >= 2 else 1)" 2>/dev/null; then
  log_pass "Grafana has $DS_COUNT datasource(s) provisioned (>= 2)"
else
  log_fail "Expected >= 2 datasources, got $DS_COUNT"
fi

# Check Prometheus datasource health (supports /health API)
PROM_HEALTH=$(curl -sf -u "$GF_AUTH" "$GRAFANA_URL/api/datasources/uid/prometheus/health" 2>/dev/null || echo '{}')
PROM_STATUS=$(echo "$PROM_HEALTH" | pyjson "
import sys, json
try:
    data = json.load(sys.stdin)
    print(data.get('status', 'unknown'))
except: print('unknown')
")
PROM_STATUS="${PROM_STATUS:-unknown}"
echo "  Datasource 'prometheus' health status: $PROM_STATUS"
if [ "$PROM_STATUS" = "OK" ]; then
  log_pass "Grafana datasource 'prometheus' is healthy (status=OK)"
else
  log_fail "Grafana datasource 'prometheus' health check failed (status: $PROM_STATUS)"
fi

# Check Tempo datasource exists (Grafana 11 Tempo plugin does not expose /health)
TEMPO_DS=$(curl -sf -u "$GF_AUTH" "$GRAFANA_URL/api/datasources/uid/tempo" 2>/dev/null || echo '{}')
TEMPO_TYPE=$(echo "$TEMPO_DS" | pyjson "
import sys, json
try:
    data = json.load(sys.stdin)
    print(data.get('type', 'missing'))
except: print('missing')
")
TEMPO_TYPE="${TEMPO_TYPE:-missing}"
echo "  Datasource 'tempo' type: $TEMPO_TYPE"
if [ "$TEMPO_TYPE" = "tempo" ]; then
  log_pass "Grafana datasource 'tempo' is provisioned and reachable (type=tempo)"
else
  log_fail "Grafana datasource 'tempo' missing or wrong type (got: $TEMPO_TYPE)"
fi

echo ""

# ─── Step 6: Assert alert rule fires ────────────────────────────────────────
echo ">>> STEP 6: Asserting Prometheus alert fires on error spike..."

# Fire a FRESH error burst immediately before evaluating the alert. Earlier
# steps (metric scrape wait, Tempo trace-search poll) can take >60s, by which
# point rate(errors[1m]) from the Step-2 burst has decayed below the threshold.
# A fresh burst here makes the error-rate alert deterministic regardless of how
# long the preceding assertions took.
log_info "Firing a fresh burst of 40 /error requests to drive the error-rate alert..."
for i in $(seq 1 40); do
  curl -sf "$APP_URL/error" -o /dev/null 2>/dev/null || true
done

echo "  Waiting up to 120s for ErrorSpike or HighErrorRate alert to become pending/firing..."

ALERT_STATE="inactive"
MAX_WAIT=120
WAITED=0

while [ "$WAITED" -lt "$MAX_WAIT" ]; do
  RULES_RESPONSE=$(curl -sf "$PROMETHEUS_URL/api/v1/rules?type=alert" 2>/dev/null || echo '{}')
  FOUND_STATE=$(echo "$RULES_RESPONSE" | python3 -c "
import sys, json
try:
    data = json.load(sys.stdin)
    groups = data.get('data', {}).get('groups', [])
    for g in groups:
        for rule in g.get('rules', []):
            name = rule.get('name', '')
            state = rule.get('state', 'inactive')
            # Strict: ONLY the 5xx error-rate alerts count. HighLatency must not
            # be accepted as a stand-in, or a broken error alert could pass.
            if name in ('ErrorSpike', 'HighErrorRate'):
                if state in ('firing', 'pending'):
                    print(name + ':' + state)
                    sys.exit(0)
    print('inactive')
except Exception:
    print('inactive')
" 2>/dev/null || echo "inactive")
  ALERT_STATE="${FOUND_STATE:-inactive}"
  echo "  Alert state at ${WAITED}s: $ALERT_STATE"

  if echo "$ALERT_STATE" | grep -qE "pending|firing"; then
    break
  fi

  sleep 10
  WAITED=$((WAITED + 10))
done

if echo "$ALERT_STATE" | grep -qE "pending|firing"; then
  log_pass "Alert transitioned to '$ALERT_STATE' after error burst"
else
  log_fail "Alert did not fire within ${MAX_WAIT}s (final state: $ALERT_STATE)"
fi

echo ""

# ─── Summary ────────────────────────────────────────────────────────────────
echo "============================================================"
echo "  VERIFICATION SUMMARY"
echo "============================================================"
echo -e "  ${GREEN}PASSED: $PASS${NC}"
echo -e "  ${RED}FAILED: $FAIL${NC}"
echo ""

if [ "$FAIL" -eq 0 ]; then
  echo -e "  ${GREEN}ALL ASSERTIONS PASSED${NC}"
  EXIT_CODE=0
else
  echo -e "  ${RED}$FAIL ASSERTION(S) FAILED${NC}"
  EXIT_CODE=1
fi

echo ""
echo ">>> Tearing down docker compose stack..."
cd "$PROJECT_DIR"
docker compose down -v 2>&1 | tail -5

echo ""
echo "============================================================"
echo "  Stack torn down. Exit code: $EXIT_CODE"
echo "============================================================"

exit $EXIT_CODE
