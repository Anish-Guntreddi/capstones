# Capstones — Portfolio Flagships

A monorepo of cross-category flagship engineering projects, each built one vertical slice at a
time and verified end-to-end (tests + working flow + independent Codex review + security audit).

> **Live showcase:** https://anish-guntreddi.github.io/capstones/ — a static GitHub Pages
> site (source in [`/site`](site)) where each project card shows the real defects its
> independent review caught, struck through and stamped FIXED.

## Projects

| # | Project | What it shows | Stack |
|---|---------|---------------|-------|
| 1 | [SecretHawk](projects/01-secrethawk)     | Secret scanning, rule engines, CLI UX     | TypeScript CLI |
| 2 | [FlagForge](projects/02-flagforge)       | API design, Postgres+Redis, SDK           | Node/TS, Postgres, Redis |
| 3 | [WarehouseLab](projects/03-warehouselab) | Dimensional modeling, dbt, orchestration  | dbt, Python, Postgres |
| 4 | [ObserveKit](projects/04-observekit)     | Metrics/logs/traces, dashboards, alerts   | OTel, Prometheus, Grafana |
| 5 | [InsightFlow](projects/05-insightflow)   | Product analytics, funnels, retention     | Next.js, Postgres |
| 6 | [ExperimentLab](projects/06-experimentlab)| Frequentist + Bayesian A/B stats         | Next.js, Python stats |
| 7 | [KnowFlow](projects/07-knowflow)         | Offline notes, full-text search           | Kotlin, Compose, Room |
| 8 | [TripNest](projects/08-tripnest)         | Offline-first trips, maps, sync           | Swift, SwiftData, MapKit |

## How this repo is built

See [`CLAUDE.md`](CLAUDE.md) for the build rules and [`docs/progress.md`](docs/progress.md) for
the live slice ledger. Each project is self-contained with its own README, tests, and (where a
stack is needed) `docker-compose.yml`.

Orchestration model: an Opus-4.8 lead delegates slice implementation to Sonnet/Haiku agents,
Codex independently reviews each slice, and a Semgrep + dependency security audit gates every
project phase.

## License

MIT
