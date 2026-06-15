# ObserveKit — build spec (delegation brief)

A self-contained observability stack you can point at the other services: metrics, logs, traces,
dashboards, and alerting.

## Vertical slice 1 (build first, E2E)
An instrumented sample service emits OpenTelemetry metrics + traces → collected → visible on a
Grafana dashboard, with one alert rule that fires on a synthetic error spike.

## Full v1 scope
1. A small instrumented sample app (Node/TS or Python) exporting OTel traces + metrics + structured logs.
2. OpenTelemetry Collector config (receivers → processors → exporters).
3. Prometheus (metrics) + Tempo or Jaeger (traces) + Loki (logs) — pick a lean subset; Prometheus + Tempo + Loki via docker-compose.
4. Grafana provisioned with datasources + a dashboard JSON (RED metrics: rate/errors/duration) committed as code.
5. Alerting: a Prometheus/Grafana alert rule (e.g. high error rate) with a test that triggers it via synthetic load.

## Stack
docker-compose: otel-collector, prometheus, tempo, loki, grafana (all provisioned as code). Sample
app instrumented with `@opentelemetry/*` (or OTel Python). Dashboards + datasources + alert rules
checked in under `grafana/provisioning/` and `prometheus/`.

## Verification gates
- `docker compose up` brings the stack healthy; sample app starts and emits telemetry.
- An integration/e2e script generates load, then asserts: Prometheus has the app's metrics
  (query the Prometheus HTTP API and assert a counter > 0), Tempo/Jaeger has traces for the
  service, Grafana datasources resolve (API health), and the alert rule transitions to firing
  under a synthetic error burst (query alertmanager/Grafana alert state).
- Dashboards load without "datasource not found" errors (validate JSON + provisioning).
- Use alt host ports to avoid conflicts; tear down at the end.

## Security audit focus
No default Grafana admin password committed (use env), no exposed unauthenticated endpoints
beyond localhost, collector not an open relay, secrets via env.
