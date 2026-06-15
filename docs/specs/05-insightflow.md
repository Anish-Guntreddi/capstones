# InsightFlow — build spec (delegation brief)

A product-analytics dashboard: ingest events → compute funnels, retention, active users, and
top events → visualize. Reuses the event/DB patterns; its seeded data also feeds ExperimentLab.

## Vertical slice 1 (build first, E2E)
POST an event to the ingest API → it's stored in Postgres → the dashboard shows updated event
counts / daily active users for the seeded + new data.

## Full v1 scope
1. **Ingest API**: `POST /api/events` (zod-validated: `{ userId, event, timestamp?, properties? }`),
   batched insert, idempotency key support. Parameterized SQL only.
2. **Event store**: Postgres `events` table (indexed on event, user, time) + a `users` dim.
3. **Metrics** (SQL, each with a golden value over seeded data):
   - Active users (DAU/WAU/MAU) time series.
   - Top events by volume.
   - **Funnel**: ordered-step conversion (e.g. signup → activate → purchase) with per-step drop-off.
   - **Retention**: cohort retention matrix (Day 0 / Day 1 / Day 7).
4. **Dashboard** (Next.js App Router, server components): charts (a lightweight chart lib),
   date-range filter, funnel view, retention heatmap. Clean, accessible UI.
5. **Seed**: deterministic synthetic events so every metric has a hand-checkable golden value.

## Stack
Next.js (App Router, TS strict) + Postgres (`pg`, parameterized) + a charting lib (e.g. Recharts
or visx). `docker-compose.yml` postgres:16. Tests: vitest for the metric SQL/aggregation
functions (golden values), an API test for ingest validation, and a Playwright smoke for the
dashboard rendering the seeded numbers (optional but preferred).

## Verification gates
- `docker compose up` + `npm run migrate && npm run seed` works.
- Metric functions return GOLDEN values matching the seed (funnel conversion %, DAU on a date,
  retention cell) — asserted in tests against a live Postgres.
- Ingest API: invalid payload → 400; valid → stored and reflected in counts.
- Dashboard builds (`next build`) and renders seeded numbers (Playwright or a server-render test).
- Security: parameterized SQL, input validation, no secret leakage, npm audit (prod) clean,
  Semgrep clean.

## Security audit focus
SQLi via event `properties`/filters, injection via date-range params, XSS in any rendered event
properties (escape/encode), unauthenticated write abuse on ingest (consider an ingest key).
