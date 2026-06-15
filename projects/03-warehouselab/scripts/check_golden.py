#!/usr/bin/env python3
"""Golden value check: verify known aggregates from the mart layer.

Hand-computed golden values from the seed data:

Order 1 (2024-02-01):
  item 1: qty=2, price=10.00 -> 20.00
  item 2: qty=1, price=20.00 -> 20.00
  subtotal = 40.00

Total revenue across ALL order items (items 1-40):
  item 1:  2*10=20, item 2:  1*20=20, item 3:  1*50=50, item 4:  1*100=100
  item 5:  4*5=20,  item 6:  1*15=15, item 7:  2*25=50, item 8:  1*75=75
  item 9:  1*200=200,item10: 1*80=80,  item11: 3*10=30, item12: 1*30=30
  item13: 2*20=40, item14: 1*150=150, item15: 5*8=40,  item16: 1*50=50
  item17: 1*40=40, item18: 1*300=300, item19: 2*100=200,item20: 2*25=50
  item21: 1*10=10, item22: 2*5=10,   item23: 1*200=200,item24: 3*20=60
  item25: 2*15=30, item26: 1*75=75,  item27: 1*80=80,  item28: 2*30=60
  item29: 1*150=150,item30: 2*50=100,item31: 3*8=24,   item32: 2*40=80
  item33: 1*100=100,item34: 1*25=25, item35: 1*300=300,item36: 4*10=40
  item37: 1*20=20, item38: 1*200=200,item39: 2*80=160, item40: 3*5=15

Total = 20+20+50+100+20+15+50+75+200+80+30+30+40+150+40+50+40+300+200+50
       +10+10+200+60+30+75+80+60+150+100+24+80+100+25+300+40+20+200+160+15
      = 3299.00
"""
from __future__ import annotations

import os
import re
import sys

try:
    import psycopg2
except ImportError:
    print("ERROR: psycopg2 not found. Install it with: uv pip install psycopg2-binary")
    sys.exit(1)

# Connection parameters from environment (matches .env.example defaults).
# The schema is set via search_path in connection options — never interpolated
# into query strings — so identifiers are fully static literals below.
_SCHEMA = os.environ.get("WAREHOUSE_SCHEMA", "public")

# Harden against an untrusted WAREHOUSE_SCHEMA: it is interpolated into the
# libpq `options` connection string (`-c search_path=...`), so a value with a
# space could append extra `-c` settings. Restrict to a plain SQL identifier.
if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", _SCHEMA):
    raise SystemExit(
        f"Invalid WAREHOUSE_SCHEMA {_SCHEMA!r}: must be a plain SQL identifier "
        "([A-Za-z_][A-Za-z0-9_]*)."
    )

CONN_PARAMS = {
    "host": os.environ.get("WAREHOUSE_HOST", "localhost"),
    "port": int(os.environ.get("WAREHOUSE_PORT", "55433")),
    "user": os.environ.get("WAREHOUSE_USER", "warehouse"),
    "password": os.environ.get("WAREHOUSE_PASSWORD", "warehouse_secret"),
    "dbname": os.environ.get("WAREHOUSE_DB", "warehouse"),
    # Set search_path at connection time; all queries below use unqualified names.
    "options": f"-c search_path={_SCHEMA}",
}

# Hand-computed golden values
GOLDEN_TOTAL_REVENUE = 3299.00
GOLDEN_DATE_REVENUE = {"2024-02-01": 40.00}  # order 1 only
GOLDEN_FCT_ROW_COUNT = 40


def check_total_revenue(cur) -> bool:
    cur.execute("SELECT SUM(total_revenue) FROM mart_daily_revenue")
    result = cur.fetchone()[0]
    actual = float(result)
    expected = GOLDEN_TOTAL_REVENUE
    ok = abs(actual - expected) <= 0.01
    print(f"[{'PASS' if ok else 'FAIL'}] Total revenue: expected={expected:.2f} actual={actual:.2f}")
    return ok


def check_daily_revenue_for_date(cur, date_str: str, expected: float) -> bool:
    cur.execute(
        "SELECT total_revenue FROM mart_daily_revenue WHERE order_date = %s",
        (date_str,),
    )
    row = cur.fetchone()
    if row is None:
        print(f"[FAIL] Revenue for {date_str}: no row found (expected {expected:.2f})")
        return False
    actual = float(row[0])
    ok = abs(actual - expected) <= 0.01
    print(f"[{'PASS' if ok else 'FAIL'}] Revenue for {date_str}: expected={expected:.2f} actual={actual:.2f}")
    return ok


def check_fct_row_count(cur) -> bool:
    cur.execute("SELECT COUNT(*) FROM fct_order_items")
    count = cur.fetchone()[0]
    expected = GOLDEN_FCT_ROW_COUNT
    ok = count == expected
    print(f"[{'PASS' if ok else 'FAIL'}] fct_order_items row count: expected={expected} actual={count}")
    return ok


def main() -> None:
    print("=== WarehouseLab Golden Value Check ===")
    print(f"Connecting to {CONN_PARAMS['host']}:{CONN_PARAMS['port']}/{CONN_PARAMS['dbname']}")

    try:
        conn = psycopg2.connect(**CONN_PARAMS)
    except Exception as exc:
        print(f"ERROR: Could not connect to Postgres: {exc}")
        sys.exit(1)

    try:
        cur = conn.cursor()
        results = [
            check_total_revenue(cur),
            *(
                check_daily_revenue_for_date(cur, date_str, expected)
                for date_str, expected in GOLDEN_DATE_REVENUE.items()
            ),
            check_fct_row_count(cur),
        ]
    finally:
        conn.close()

    print()
    if all(results):
        print("ALL GOLDEN CHECKS PASSED")
    else:
        failed = sum(1 for r in results if not r)
        print(f"{failed}/{len(results)} GOLDEN CHECK(S) FAILED")
        sys.exit(1)


if __name__ == "__main__":
    main()
