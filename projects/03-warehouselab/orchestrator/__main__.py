"""CLI entry point: python -m orchestrator run"""
from __future__ import annotations

import logging
import os
import sys
from pathlib import Path

from .dag import Task
from .runner import run_pipeline

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
    datefmt="%Y-%m-%dT%H:%M:%S",
)
logger = logging.getLogger("warehouselab.orchestrator")

# Resolve paths relative to project root (parent of orchestrator package)
PROJECT_ROOT = Path(__file__).parent.parent
DBT_BIN = str(PROJECT_ROOT / ".venv" / "bin" / "dbt")
DBT_PROFILES_DIR = str(PROJECT_ROOT)

# Environment variables to pass to dbt subprocesses
DBT_ENV = {
    "DBT_PROFILES_DIR": DBT_PROFILES_DIR,
    "WAREHOUSE_HOST": os.environ.get("WAREHOUSE_HOST", "localhost"),
    "WAREHOUSE_PORT": os.environ.get("WAREHOUSE_PORT", "55433"),
    "WAREHOUSE_USER": os.environ.get("WAREHOUSE_USER", "warehouse"),
    "WAREHOUSE_PASSWORD": os.environ.get("WAREHOUSE_PASSWORD", "warehouse_secret"),
    "WAREHOUSE_DB": os.environ.get("WAREHOUSE_DB", "warehouse"),
    "WAREHOUSE_SCHEMA": os.environ.get("WAREHOUSE_SCHEMA", "public"),
}

TASKS = {
    "dbt_seed": Task(
        name="dbt_seed",
        command=[DBT_BIN, "seed", "--project-dir", str(PROJECT_ROOT)],
        depends_on=[],
        max_retries=1,
        retry_delay=2.0,
    ),
    "dbt_run": Task(
        name="dbt_run",
        command=[DBT_BIN, "run", "--project-dir", str(PROJECT_ROOT)],
        depends_on=["dbt_seed"],
        max_retries=1,
        retry_delay=2.0,
    ),
    "dbt_test": Task(
        name="dbt_test",
        command=[DBT_BIN, "test", "--project-dir", str(PROJECT_ROOT)],
        depends_on=["dbt_run"],
        max_retries=0,
        retry_delay=0.0,
    ),
}


def cmd_run() -> None:
    manifest_path = PROJECT_ROOT / "target" / "run_manifest.json"
    logger.info("Starting WarehouseLab pipeline. Manifest will be at: %s", manifest_path)
    try:
        manifest = run_pipeline(
            tasks=TASKS,
            env=DBT_ENV,
            manifest_path=manifest_path,
        )
        statuses = {n: r["status"] for n, r in manifest["tasks"].items()}
        logger.info("Pipeline complete. Task statuses: %s", statuses)
    except RuntimeError as exc:
        logger.error("Pipeline error: %s", exc)
        sys.exit(1)


def main(argv: list[str] | None = None) -> None:
    args = argv if argv is not None else sys.argv[1:]
    if not args or args[0] == "run":
        cmd_run()
    else:
        print(f"Unknown command: {args[0]}", file=sys.stderr)
        print("Usage: python -m orchestrator run", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
