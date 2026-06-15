# FlagForge — build spec (delegation brief)

Feature-flag service: API + Postgres + Redis + a TypeScript SDK. The backend spine other
projects can reuse.

## Vertical slice 1 (build first, must work E2E)
Create a flag via API → evaluate it for a user context via the SDK → get the right variant.
- `POST /flags` creates a flag (key, enabled, rules). `GET /flags/:key/evaluate?ctx=...`
  returns the resolved value for a context.
- Postgres stores flags; Redis caches evaluations with pub/sub invalidation on write.

## Full v1 scope (slices after 1)
2. Targeting rules: boolean flags + multivariate, percentage rollouts (sticky bucketing by
   hash of `flagKey:contextKey`), attribute conditions (eq/in/gt/contains).
3. SDK (`@flagforge/sdk-node`): local evaluation with streamed ruleset, `getBooleanFlag`,
   `getVariant`, offline default fallback, event hook.
4. Admin: list/update/archive flags, audit log of changes, API-key auth for write ops.
5. Analytics: count evaluations per flag/variant (exposure events) to Postgres.

## Stack
- Fastify + TypeScript (strict), `pg` with parameterized queries (no ORM lock-in; use `kysely`
  or raw `pg` with a thin query layer), `ioredis`, `zod` for all input validation, `argon2` if
  any secret hashing. Auth: API key in `Authorization` header, hashed at rest.
- `docker-compose.yml`: postgres:16 + redis:7. Migrations via `node-pg-migrate` or SQL files +
  a migrate script. Seed script with demo flags.
- Tests: `vitest` + `supertest`/`fastify.inject` for API, `testcontainers` OR a compose-up in CI
  for integration; SDK unit tests for bucketing determinism (same input → same bucket).

## Verification gates
- `docker compose up -d` brings up pg+redis; `npm run migrate && npm run seed` works.
- Integration test: create flag → evaluate → correct variant; percentage rollout is
  deterministic and within tolerance over 10k synthetic contexts.
- API-key auth: unauthenticated write → 401; read evaluate is public or key-gated per design.
- Security: parameterized queries only, helmet/security headers, rate limiting on write,
  secrets via env. Semgrep + npm audit clean.

## Security audit focus (post-phase)
SQLi via the rules JSON, auth bypass on write routes, Redis key injection, SSRF n/a, secret
leakage in logs (redact API keys), ReDoS in any user-supplied regex conditions.
