# WarehouseLab

A dbt + Python orchestrator data warehouse project on Postgres.

## Architecture

```
seeds (CSV)
  raw_customers  raw_products  raw_orders  raw_order_items
       |               |            |              |
       v               v            v              v
staging (views)
  stg_customers  stg_products  stg_orders  stg_order_items
       |               |            |              |
       +---------------+------------+--------------+
                               |
                               v
marts (tables)
  dim_customers   dim_products   dim_date
       \               |              /
        \              |             /
         +-------------+------------+
                       |
                  fct_order_items  (grain: one row per order line)
                       |
                mart_daily_revenue (aggregate by date)
```

### Star Schema

```
                    dim_date
                       |
  dim_customers ---fct_order_items--- dim_products
                       |
               mart_daily_revenue
```

### Model Lineage

| Layer   | Model                | Materialisation | Description                          |
|---------|----------------------|-----------------|--------------------------------------|
| Staging | stg_customers        | view            | Deduplicated, cast, standardised      |
| Staging | stg_products         | view            | Deduplicated, positive-price filter   |
| Staging | stg_orders           | view            | Cast, status normalised               |
| Staging | stg_order_items      | view            | Cast, line_revenue computed           |
| Marts   | dim_customers        | table           | Customer dimension                    |
| Marts   | dim_products         | table           | Product dimension                     |
| Marts   | dim_date             | table           | Calendar spine from order date range  |
| Marts   | fct_order_items      | table           | Fact: one row per order line          |
| Marts   | mart_daily_revenue   | table           | Aggregate: revenue per calendar day   |

## Golden Values

| Check                         | Expected  |
|-------------------------------|-----------|
| Total revenue (all orders)    | 3299.00   |
| Revenue on 2024-02-01         | 40.00     |
| fct_order_items row count     | 40        |

Revenue for 2024-02-01 hand-computed: order 1 has 2 items (2×$10 + 1×$20 = $40).

## How to Run

### Prerequisites

- Docker
- `uv` (https://github.com/astral-sh/uv)

### 1. Start Postgres

```bash
docker run -d --name wl-pg \
  -e POSTGRES_DB=warehouse \
  -e POSTGRES_USER=warehouse \
  -e POSTGRES_PASSWORD=warehouse_secret \
  -p 55433:5432 postgres:16

docker exec wl-pg pg_isready -U warehouse
```

### 2. Create venv and install dependencies

```bash
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -r requirements.txt
```

### 3. Set environment variables

```bash
export WAREHOUSE_HOST=localhost
export WAREHOUSE_PORT=55433
export WAREHOUSE_USER=warehouse
export WAREHOUSE_PASSWORD=warehouse_secret
export WAREHOUSE_DB=warehouse
export WAREHOUSE_SCHEMA=public
export DBT_PROFILES_DIR=$(pwd)
```

### 4. Run dbt manually

```bash
.venv/bin/dbt seed   --project-dir .
.venv/bin/dbt run    --project-dir .
.venv/bin/dbt test   --project-dir .
```

### 5. Run via orchestrator

```bash
python -m orchestrator run
# Manifest written to target/run_manifest.json
```

### 6. Golden value check

```bash
.venv/bin/python scripts/check_golden.py
```

### 7. Orchestrator unit tests (no Postgres required)

```bash
.venv/bin/pytest tests/test_orchestrator.py -v
```

### 8. Tear down

```bash
docker rm -f wl-pg
```
