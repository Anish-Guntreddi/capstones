# Slice Ledger

Legend: ⬜ not started · 🟡 in progress · ✅ done (tests + e2e + codex review + security audit green)

## Projects

| # | Project | Area | Status | Notes |
|---|---------|------|--------|-------|
| 1 | SecretHawk   | Security (CLI)        | 🟡 | |
| 2 | FlagForge    | Backend               | ⬜ | |
| 3 | WarehouseLab | Data engineering      | ⬜ | |
| 4 | ObserveKit   | Cloud/DevOps          | ⬜ | |
| 5 | InsightFlow  | Analytics dashboard   | ⬜ | |
| 6 | ExperimentLab| Statistics            | ⬜ | |
| 7 | KnowFlow     | Android               | ⬜ | |
| 8 | TripNest     | iOS                   | ⬜ | |

## SecretHawk slices
| Slice | Flow | Status |
|-------|------|--------|
| 1 | scan a dir → detect a planted secret → exit non-zero + JSON report | 🟡 |
| 2 | rule pack (regex + entropy) with named detectors | ⬜ |
| 3 | ignore/allowlist + baseline file | ⬜ |
| 4 | SARIF + pretty terminal report | ⬜ |
| 5 | pre-commit hook mode | ⬜ |

## Audit log
_(security-audit results appended here after each project phase)_
