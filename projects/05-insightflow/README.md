# InsightFlow

Product analytics dashboard: ingest events → compute funnels, retention, active users, top events → visualize.

## Stack

- **Next.js 15** (App Router, TypeScript strict, server components)
- **Postgres 16** via `pg` — parameterized queries only, no string interpolation
- **Zod** for all input validation
- **Recharts** for charts
- **Vitest** for unit + integration tests

## Quick start

```bash
# 1. Start Postgres (non-default port to avoid conflicts)
docker run -d --name if-pg \
  -e POSTGRES_DB=insightflow \
  -e POSTGRES_USER=insightflow \
  -e POSTGRES_PASSWORD=insightflow_secret \
  -p 55434:5432 postgres:16

# 2. Install dependencies
npm install

# 3. Set DATABASE_URL (copy .env.local or export directly)
export DATABASE_URL=postgresql://insightflow:insightflow_secret@localhost:55434/insightflow

# 4. Run migrations
npm run migrate

# 5. Seed synthetic data
npm run seed

# 6. Run tests
npm run test:run

# 7. Start dev server
npm run dev
```

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | Postgres connection string |
| `INGEST_KEY` | No | If set, POST /api/events requires `x-api-key` header matching this value |

## Seed golden values

The seed (`npm run seed`) inserts deterministic synthetic data:

- **100 users** (`user_001` … `user_100`), all first seen `2024-01-01`
- **Events over 2024-01-01 to 2024-01-14**
  - Users 1–50: `page_view` every day (all 14 days)
  - Users 51–100: `page_view` days 1–7 only
- **Funnel events** (all on 2024-01-01):
  - `signup`: all 100 users
  - `add_to_cart`: users 1–80
  - `checkout`: users 1–60
  - `purchase`: users 1–40

### Asserted golden values

| Metric | Value | Derivation |
|---|---|---|
| DAU 2024-01-01 | **100** | All 100 users active |
| DAU 2024-01-08 | **50** | Only users 1–50 still active |
| DAU 2024-01-14 | **50** | Only users 1–50 still active |
| `page_view` total (Jan 1–14) | **1,050** | 100×7 + 50×7 |
| Funnel: signup | **100** | All users |
| Funnel: add_to_cart | **80** | Users 1–80 |
| Funnel: checkout | **60** | Users 1–60 |
| Funnel: purchase | **40** | Users 1–40 |
| Drop-off signup→add_to_cart | **20%** | (100−80)/100 |
| Drop-off add_to_cart→checkout | **25%** | (80−60)/80 |
| Drop-off checkout→purchase | **33.33%** | (60−40)/60 |
| Retention cohort 2024-01-01 day0 | **100** | All 100 users joined that day |
| Retention cohort 2024-01-01 day1 | **100** | All 100 users have events on Jan 2 |
| Retention cohort 2024-01-01 day7 | **50** | Day 7 = Jan 8; only users 1–50 (active all 14 days) return |

## API

### `POST /api/events`

Ingest one or many events. Requires `DATABASE_URL`. Optionally gated by `INGEST_KEY`.

**Single event:**
```json
{ "userId": "user_001", "event": "page_view", "timestamp": "2024-01-01T10:00:00Z", "properties": {}, "eventId": "unique-id" }
```

**Batch:**
```json
[{ "userId": "user_001", "event": "signup" }, { "userId": "user_002", "event": "signup" }]
```

**Responses:**
- `200 { "inserted": N }` — success
- `400 { "error": "...", "details": {...} }` — validation failure
- `401 { "error": "Unauthorized..." }` — missing/wrong API key

## Security

- All SQL uses parameterized queries (`$1`, `$2`, …) — no string interpolation ever
- All ingest input validated with Zod before touching the database
- Credentials only from environment variables (never hardcoded)
- `INGEST_KEY` env gates write access when set
- XSS: event names rendered via React JSX (auto-escaped) or `<code>` tags
