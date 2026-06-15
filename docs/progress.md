# Slice Ledger

Legend: ⬜ not started · 🟡 in progress · ✅ done (tests + e2e + codex review + security audit green)

## Projects

| # | Project | Area | Status | Notes |
|---|---------|------|--------|-------|
| 1 | SecretHawk   | Security (CLI)        | ✅ | 75 tests green; e2e exit codes correct; npm audit + Semgrep clean; Codex review: rounds 1–2 caught 7 real defects, round 3 = 6 FIXED + #4 code-verified with regression test added |
| 2 | FlagForge    | Backend               | ✅ | 76 tests green LIVE vs Docker Postgres+Redis; create→evaluate→stats + SDK parity; supply-chain hardened (argon2→@node-rs/argon2, fastify→5.8.5, fast-uri@3.1.2) → prod npm audit 0 vulns; Semgrep 0; Codex caught 2 MAJOR auth holes (unauthenticated exposure writes, O(n) timing-leaky key check) → fixed (authed exposure, sha256-lookup+argon2, uniform 401, merged PATCH validation) → APPROVE |
| 3 | WarehouseLab | Data engineering      | ✅ | dbt star schema (4 staging + dim_customers/products/date + fct_order_items + daily-revenue mart); dbt test PASS=50/0; Python DAG orchestrator (topo+retry+cycle-detect) 16 pytest; golden values reconciled to seed CSVs (rev=3299.00); Semgrep 0; Codex APPROVE (2 MINOR; schema-injection guard hardened) |
| 4 | ObserveKit   | Cloud/DevOps          | ✅ | OTel-instrumented app → collector → Prometheus + Tempo + Grafana (provisioned as code) + alert rules; strict e2e verify 7/7 LIVE (metrics>0, real Tempo trace search, datasource health, HighErrorRate alert fires); Codex caught exposed Prometheus admin API + lenient verify assertions → all fixed; APPROVE |
| 5 | InsightFlow  | Analytics dashboard   | ✅ | Next.js + Postgres; ingest API + DAU/funnel/retention metrics; 26 tests LIVE w/ golden values; full smoke pass; prod audit 0; fixed static-prerender staleness (force-dynamic) + empty-overview; Codex caught retention cohort/timezone correctness bugs + non-constant-time key → fixed (MIN-event cohort, UTC bucketing, timingSafeEqual) w/ regression tests; APPROVE |
| 6 | ExperimentLab| Statistics            | ✅ | Next.js A/B stats; frequentist (two-prop z-test, sample size, MDE) + Bayesian (Beta-Binomial, P(B>A), seeded MC); 30 tests vs known reference values (z=2.6774/p=0.00742, Beta(8,4)=0.6667, Acklam invCDF); Semgrep 0, 0 high/crit; Codex verified math correct + caught unenforced zod validation → fixed (parse() at boundaries) w/ regression tests; APPROVE |
| 7 | KnowFlow     | Android               | ⬜ | |
| 8 | TripNest     | iOS                   | ⬜ | |

## SecretHawk slices
| Slice | Flow | Status |
|-------|------|--------|
| 1 | scan a dir → detect a planted secret → exit non-zero + JSON report | ✅ |
| 2 | rule pack (regex + entropy) with named detectors | ✅ |
| 3 | ignore/allowlist + baseline file | ✅ |
| 4 | SARIF + pretty terminal report | ✅ |
| 5 | pre-commit hook mode | ✅ |

## Audit log
- **2026-06-15 — ExperimentLab phase**: Semgrep ERROR `0 findings`; prod audit 0 high/critical (2 moderate postcss via Next, present across versions). No `eval`/`Function`/injection sinks. Codex verified the statistics are numerically correct against references, but found the zod validation schemas were DEFINED BUT NEVER ENFORCED — impossible inputs produced NaN, negative sample sizes, and improper Beta posteriors. Fixed by adding cross-field `.refine()` and calling `.parse()` at every public stat function boundary; `relativeLift` made nullable for the control-rate-0 case. 30 tests incl. 5 validation regressions. **Result: SECURE.**
- **2026-06-15 — InsightFlow phase**: prod npm audit `0 vulnerabilities` (Next.js upgraded). Semgrep ERROR `0 findings`; all SQL parameterized, React auto-escaping (no XSS), ingest zod-validated. Codex review found 2 MAJOR analytics-correctness bugs (retention cohorts derived from a never-lowered `first_seen_at` → wrong cohort on out-of-order ingest; day bucketing dependent on the DB session timezone) + non-constant-time ingest-key compare. All fixed: cohort from `MIN(occurred_at)`, explicit `AT TIME ZONE 'UTC'` bucketing, `timingSafeEqual`; 3 regression tests (out-of-order, UTC boundary, session-TZ invariance). 26 tests green live. **Result: SECURE.**
- **2026-06-15 — ObserveKit phase**: Codex review found a MAJOR security exposure (Prometheus `--web.enable-admin-api` enabled on a host-published port → unauthenticated destructive TSDB endpoints) plus two MAJOR *verification-integrity* gaps (the e2e script accepted `HighLatency` as a stand-in for the error alert, and "trace tags exist / collector exported spans" as a stand-in for a real Tempo trace) and a hardcoded Grafana dev password. All fixed: admin API removed, alert assertion restricted to `ErrorSpike`/`HighErrorRate`, trace assertion now strictly polls Tempo's `/api/search` for a queryable trace, password env-required (no fallback) with `.env.example` placeholder. Strict e2e verify passes 7/7 live; secrets gitignored. **Result: SECURE.**
- **2026-06-15 — FlagForge phase**: prod npm audit `0 vulnerabilities` after hardening (removed argon2's vulnerable tar/node-pre-gyp chain via @node-rs/argon2; upgraded fastify 4→5.8.5 to clear request-spoofing/body-bypass CVEs; pinned fast-uri@3.1.2 for path-traversal). Semgrep `0 findings`. Codex review found 2 MAJOR auth defects (unauthenticated `recordExposure` DB writes; O(n) sequential argon2 key scan with timing/enumeration leak) + 1 validation gap — all fixed (O(1) sha256 lookup_hash + argon2 verify, authenticated exposure, uniform 401, merged-state PATCH validation). 76 tests green incl. live integration vs Docker Postgres+Redis. **Result: SECURE.**
- **2026-06-15 — SecretHawk phase**: npm audit `0 vulnerabilities`; Semgrep `--config auto` ERROR severity → `0 findings`; PostToolUse Semgrep hook gated every edit. Codex independent review across 3 rounds found and forced fixes for 7 correctness/security defects (duplicate findings, hex blind spot, ReDoS surface, gitignore mis-scoping, PEM fingerprint collision, single-file root, unquoted-form gaps). 75 regression/unit/e2e tests green. **Result: SECURE.**
