# Capstones Monorepo — Base Principles

This repo builds the portfolio "8 flagships" from the PRD Prompt Pack. One project at a time,
one vertical slice at a time. A slice is **done** only when its tests pass AND its end-to-end
user flow works against a local stack.

## Build order (shared-infra first)
1. `projects/01-secrethawk`  — CLI secret scanner (security)
2. `projects/02-flagforge`   — feature-flag backend (API + Postgres + Redis + SDK)
3. `projects/03-warehouselab`— dbt + orchestration on the DB spine
4. `projects/04-observekit`  — observability stack
5. `projects/05-insightflow` — product analytics dashboard
6. `projects/06-experimentlab`— A/B test statistics
7. `projects/07-knowflow`    — Android app (Compose + Room + FTS)
8. `projects/08-tripnest`    — iOS app (SwiftData + MapKit, offline-first)

## Orchestration & token policy
- **Opus 4.8 = orchestrator.** Owns planning, the slice ledger (`docs/progress.md`),
  cross-project integration, and final judgment. Writes little code directly.
- **Sonnet/Haiku = implementers.** Self-contained slice implementation is delegated to
  subagents with a `model` override. Haiku for mechanical/boilerplate; Sonnet for logic.
- **Codex = reviewer/validator.** Every completed slice is reviewed by Codex (`codex exec`)
  before it is marked done. Do **not** self-certify a slice.

## Quality gates (every slice, in order)
1. `lint` + `typecheck` clean
2. unit/integration tests pass
3. end-to-end flow demoable against local stack
4. **Codex review** returns no blocking findings
5. **Security audit**: `semgrep --config auto` + dependency scan, zero HIGH/CRITICAL
6. ledger row flipped to ✅ in `docs/progress.md`

## Engineering conventions
- TypeScript strict everywhere it applies. No `any` without a written reason.
- Secrets via env only; never commit credentials. `.env.example` per project.
- Parameterized queries only. Validate all external input at the boundary (zod).
- Each project self-contained: own `package.json`, `README.md`, `docker-compose.yml` where a
  stack is needed, and a `Makefile`/npm scripts exposing `dev`, `test`, `e2e`, `lint`.
- Conventional Commits. Co-author trailer on every commit.

## Security posture (non-negotiable)
- Secure-by-default libs (helmet, parameterized drivers, argon2/bcrypt for any hashing).
- No raw card data anywhere; Stripe test-mode only if payments appear.
- Run the security audit after each project phase; a HIGH finding blocks the next phase.
