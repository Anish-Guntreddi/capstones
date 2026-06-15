# ObserveKit

A self-contained observability stack: metrics, traces, dashboards, and alerting — all provisioned as code.

## Architecture

```
  ┌─────────────────────────────────────────────────────────────────┐
  │                        ObserveKit Stack                         │
  │                                                                 │
  │   ┌─────────────┐    OTLP/HTTP    ┌────────────────────────┐   │
  │   │  Sample App  │───────────────▶│   OTel Collector        │   │
  │   │ (Node/TS)   │                │  otel/otel-contrib      │   │
  │   │             │                │                          │   │
  │   │  Endpoints: │                │  Receivers:              │   │
  │   │  /          │                │    otlp (grpc + http)   │   │
  │   │  /work      │                │                          │   │
  │   │  /error     │                │  Processors:             │   │
  │   │  /health    │                │    batch, memory_limiter │   │
  │   └─────────────┘                │                          │   │
  │                                  │  Exporters:              │   │
  │                                  │  ┌─────────┐ ┌────────┐ │   │
  │                                  │  │Prom expt│ │  OTLP  │ │   │
  │                                  │  └────┬────┘ └───┬────┘ │   │
  │                                  └───────┼──────────┼──────┘   │
  │                                          │          │           │
  │                              scrape      │          │ OTLP      │
  │                         ┌───────────────┘          │           │
  │                         ▼                          ▼           │
  │                  ┌─────────────┐           ┌─────────────┐     │
  │                  │ Prometheus  │           │    Tempo     │     │
  │                  │ + alert     │           │  (traces)    │     │
  │                  │   rules     │           │              │     │
  │                  └──────┬──────┘           └──────┬───────┘    │
  │                         │                         │             │
  │                         └──────────┬──────────────┘            │
  │                                    ▼                            │
  │                            ┌───────────────┐                   │
  │                            │    Grafana    │                   │
  │                            │  Datasources: │                   │
  │                            │  - Prometheus │                   │
  │                            │  - Tempo      │                   │
  │                            │  Dashboard:   │                   │
  │                            │  - RED metrics│                   │
  │                            └───────────────┘                   │
  └─────────────────────────────────────────────────────────────────┘
```

## Ports

| Service          | Host Port | Internal Port | Purpose                      |
|------------------|-----------|---------------|------------------------------|
| Sample App       | 38080     | 8080          | HTTP API                     |
| OTel Collector   | 34317     | 4317          | OTLP gRPC receiver           |
| OTel Collector   | 34318     | 4318          | OTLP HTTP receiver           |
| OTel Collector   | 38889     | 8889          | Prometheus scrape endpoint   |
| Prometheus       | 39090     | 9090          | Prometheus HTTP API + UI     |
| Tempo            | 33200     | 3200          | Tempo HTTP API               |
| Grafana          | 33000     | 3000          | Grafana UI                   |

## Quick Start

```bash
# 1. Copy and configure environment
cp .env.example .env
# Edit .env to set GF_SECURITY_ADMIN_PASSWORD

# 2. Start the stack
docker compose up -d

# 3. Generate some traffic
curl http://localhost:38080/
curl http://localhost:38080/work
curl http://localhost:38080/error

# 4. View dashboards
open http://localhost:33000  # Grafana (login with your .env credentials)
open http://localhost:39090  # Prometheus

# 5. Run e2e verification
./scripts/verify.sh

# 6. Tear down
docker compose down -v
```

## What Each Assertion Proves

| # | Assertion | Why It Matters |
|---|-----------|----------------|
| 1 | `observekit_http_requests_total > 0` in Prometheus | Proves the full telemetry pipeline: app → OTel Collector → Prometheus scrape |
| 2 | `observekit_http_errors_total > 0` in Prometheus | Proves the error counter RED metric flows correctly |
| 3 | Traces exist in Tempo | Proves OTLP trace export from collector → Tempo works end-to-end |
| 4 | Grafana datasources (Prometheus + Tempo) return `OK` health | Proves Grafana is provisioned and can reach backends |
| 5 | `ErrorSpike` alert transitions to `pending`/`firing` | Proves the Prometheus alert rule evaluates and fires under synthetic load |

## Provisioning

Everything is provisioned as code — no manual UI clicks:

- **Grafana datasources**: `grafana/provisioning/datasources/datasources.yaml`
- **Grafana dashboards**: `grafana/provisioning/dashboards/red-metrics.json` (RED: Rate/Errors/Duration)
- **Prometheus scrape config**: `prometheus/prometheus.yml`
- **Prometheus alert rules**: `prometheus/rules/alerts.yml`
- **OTel Collector config**: `otel-collector/config.yaml`
- **Tempo config**: `tempo/tempo.yaml`

## Security

- Grafana admin password is set via environment variable (`GF_SECURITY_ADMIN_PASSWORD`), never hardcoded
- Anonymous Grafana access is disabled
- App container runs as non-root `node` user
- OTel Collector only accepts OTLP (no unauthenticated relay to external endpoints)
- `.env` is gitignored; only `.env.example` is committed

## Alert Rules

| Alert | Condition | Severity |
|-------|-----------|----------|
| `ErrorSpike` | `increase(http_errors_total[1m]) > 5` for 15s | critical |
| `HighErrorRate` | `rate(http_errors_total[1m]) > 0.1` for 30s | warning |
| `HighLatency` | p95 latency > 500ms for 1m | warning |
