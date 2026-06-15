# FlagForge

A production-ready feature-flag service built with Fastify, TypeScript, Postgres, and Redis.

## Features

- Boolean and multivariate feature flags
- Sticky percentage rollouts (deterministic bucketing by `SHA-256(flagKey:contextKey) % 10000`)
- Attribute-based targeting rules (`eq`, `in`, `gt`, `contains`)
- Redis caching with pub/sub cache invalidation on writes
- API key authentication (argon2-hashed at rest)
- Audit log for every change (who/when/before/after)
- Exposure analytics (counts per variant)
- Node.js SDK with local evaluation and offline fallback

## Quick Start

### 1. Start Postgres and Redis

```bash
docker compose up -d
```

### 2. Configure environment

```bash
cp .env.example .env
# Edit .env if needed (defaults work with docker compose)
```

### 3. Run migrations

```bash
npm run migrate
```

### 4. Seed demo data

```bash
npm run seed
# Outputs a demo API key — save it!
```

### 5. Start the server

```bash
npm run dev
```

## API Reference

### Authentication

Write routes require an API key in the `Authorization` header:

```
Authorization: Bearer <your-api-key>
```

Read routes (`GET /flags`, `GET /flags/:key/evaluate`) are public.

### Endpoints

#### Health Check

```bash
GET /health
```

Response:
```json
{ "status": "ok", "version": "1.0.0" }
```

#### List Flags

```bash
GET /flags
GET /flags?archived=true   # include archived flags
```

Response:
```json
{
  "flags": [
    {
      "id": "uuid",
      "key": "my-flag",
      "name": "My Flag",
      "flag_type": "boolean",
      "enabled": true,
      "percentage": 50,
      "variants": [],
      "rules": [],
      "archived": false
    }
  ]
}
```

#### Create Flag

```bash
curl -X POST http://localhost:3000/flags \
  -H "Authorization: Bearer <api-key>" \
  -H "Content-Type: application/json" \
  -d '{
    "key": "new-feature",
    "name": "New Feature",
    "flag_type": "boolean",
    "enabled": true,
    "percentage": 50,
    "rules": []
  }'
```

#### Create Multivariate Flag

```bash
curl -X POST http://localhost:3000/flags \
  -H "Authorization: Bearer <api-key>" \
  -H "Content-Type: application/json" \
  -d '{
    "key": "button-color",
    "name": "Button Color Test",
    "flag_type": "multivariate",
    "enabled": true,
    "percentage": 100,
    "variants": [
      { "key": "blue", "value": "#0000ff", "weight": 50 },
      { "key": "green", "value": "#00ff00", "weight": 50 }
    ],
    "rules": [
      { "attribute": "plan", "operator": "eq", "value": "enterprise", "variant": "blue" }
    ]
  }'
```

#### Evaluate Flag

```bash
# Boolean flag
curl "http://localhost:3000/flags/new-feature/evaluate?contextKey=user-123"

# With attributes (for rule matching)
curl "http://localhost:3000/flags/button-color/evaluate?contextKey=user-123&attributes=%7B%22plan%22%3A%22enterprise%22%7D"

# Record exposure event
curl "http://localhost:3000/flags/new-feature/evaluate?contextKey=user-123&recordExposure=true"
```

Response:
```json
{
  "flagKey": "new-feature",
  "enabled": true,
  "variant": "on",
  "value": true
}
```

#### Update Flag

```bash
curl -X PATCH http://localhost:3000/flags/<flag-id> \
  -H "Authorization: Bearer <api-key>" \
  -H "Content-Type: application/json" \
  -d '{ "enabled": false, "percentage": 25 }'
```

#### Archive Flag

```bash
curl -X DELETE http://localhost:3000/flags/<flag-id> \
  -H "Authorization: Bearer <api-key>"
```

#### Flag Statistics

```bash
curl http://localhost:3000/flags/new-feature/stats
```

Response:
```json
{
  "flagKey": "new-feature",
  "totalEvaluations": 1500,
  "variants": {
    "on": 750,
    "off": 750
  }
}
```

#### Create API Key

```bash
curl -X POST http://localhost:3000/admin/api-keys \
  -H "Authorization: Bearer <existing-api-key>" \
  -H "Content-Type: application/json" \
  -d '{ "name": "my-service-key" }'
```

#### Audit Logs

```bash
curl http://localhost:3000/admin/audit-logs/<flag-id> \
  -H "Authorization: Bearer <api-key>"
```

## SDK Usage (`@flagforge/sdk-node`)

### Installation

The SDK lives in `packages/sdk-node`. In a real project you'd publish it to npm. For now:

```bash
npm install file:./packages/sdk-node
```

### Basic Usage

```typescript
import { FlagForgeClient } from '@flagforge/sdk-node';

const client = new FlagForgeClient({
  serverUrl: 'http://localhost:3000',
  refreshIntervalMs: 30_000,  // refresh ruleset every 30s
  onExposure: (event) => {
    // Optional: send exposure events to your analytics
    console.log(`Exposed: ${event.flagKey} → ${event.variant}`);
  },
});

await client.init();

// Boolean flag
const isEnabled = client.getBooleanFlag('new-feature', {
  contextKey: 'user-123',
  attributes: { plan: 'enterprise', country: 'US' },
}, false /* default */);

// Multivariate flag
const variant = client.getVariant('button-color', {
  contextKey: 'user-123',
  attributes: { plan: 'pro' },
}, 'blue' /* default */);

// Full evaluation result
const result = client.getFlag('button-color', { contextKey: 'user-123' });

// Cleanup
client.destroy();
```

### Offline Mode

Load flags directly (no server required):

```typescript
const client = new FlagForgeClient();

client.loadFlags([
  {
    id: 'flag-1',
    key: 'my-flag',
    name: 'My Flag',
    flag_type: 'boolean',
    enabled: true,
    percentage: 100,
    variants: [],
    rules: [],
    archived: false,
  }
]);

const enabled = client.getBooleanFlag('my-flag', { contextKey: 'user' }, false);
```

## Targeting Rules

Rules are evaluated in order. The first matching rule wins.

| Operator | Example | Description |
|----------|---------|-------------|
| `eq` | `{ "attribute": "plan", "operator": "eq", "value": "enterprise" }` | Exact match |
| `in` | `{ "attribute": "country", "operator": "in", "value": ["US", "CA"] }` | Value is in array |
| `gt` | `{ "attribute": "age", "operator": "gt", "value": 18 }` | Numeric greater-than |
| `contains` | `{ "attribute": "email", "operator": "contains", "value": "@company.com" }` | String contains |

## Bucketing Algorithm

Sticky bucketing ensures the same user always gets the same variant:

```
bucket = SHA-256("${flagKey}:${contextKey}")[0..8] parsed as hex % 10000
inRollout = bucket < (percentage * 100)
```

This algorithm is identical in the server (`src/shared/bucketing.ts`) and SDK (`packages/sdk-node/src/bucketing.ts`).

## Development

```bash
npm run dev      # Start with hot-reload
npm run build    # Compile TypeScript
npm run lint     # Type-check (tsc --noEmit)
npm run test     # Run tests in watch mode
npm run test:run # Run tests once (CI)
npm run migrate  # Run SQL migrations
npm run seed     # Insert demo flags + API key
```

## Security

- All SQL uses parameterized queries (`$1`, `$2`, ...) — no string concatenation
- API keys stored as argon2 hashes only — plaintext never persisted
- `@fastify/helmet` sets security headers on all responses
- `@fastify/rate-limit` protects all routes (100 req/min default)
- Secrets loaded from environment variables only

## Architecture

```
src/
├── index.ts          # Server entry point + graceful shutdown
├── app.ts            # Fastify app factory (helmet, rate-limit, routes)
├── config.ts         # Zod-validated env config
├── shared/
│   └── bucketing.ts  # Deterministic bucketing (shared with SDK)
├── db/
│   ├── pool.ts       # pg.Pool singleton
│   └── queries.ts    # All parameterized SQL queries
├── cache/
│   └── redis.ts      # ioredis client + cache helpers + pub/sub
├── routes/
│   ├── flags.ts      # CRUD: POST/GET/PATCH/DELETE /flags
│   ├── evaluate.ts   # GET /flags/:key/evaluate + GET /flags/:key/stats
│   └── admin.ts      # POST /admin/api-keys + GET /admin/audit-logs/:id
└── middleware/
    └── auth.ts       # API key Bearer auth (argon2 verify)

packages/
└── sdk-node/
    └── src/
        ├── index.ts    # FlagForgeClient + getBooleanFlag/getVariant/getFlag
        └── bucketing.ts # Identical bucketing algorithm

migrations/
├── 001_initial.sql   # flags, api_keys, audit_logs tables
└── 002_analytics.sql # exposure_events table

tests/
├── unit/
│   ├── bucketing.test.ts    # Determinism + ±2% distribution over 10k contexts
│   ├── conditions.test.ts   # eq/in/gt/contains operators + evaluateFlag
│   ├── sdk-parity.test.ts   # SDK ↔ Server bucket parity
│   └── auth.test.ts         # fastify.inject() auth tests (no live DB)
└── integration/
    └── flags.test.ts        # End-to-end (skipped without DATABASE_URL/REDIS_URL)
```
