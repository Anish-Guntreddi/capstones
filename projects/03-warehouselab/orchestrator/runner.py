"""Task runner with retry logic, structured logging, and run manifest output."""
from __future__ import annotations

import json
import logging
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional

from .dag import Task, topological_sort

logger = logging.getLogger("warehouselab.orchestrator")


def _now_iso() -> str:
    return datetime.now(tz=timezone.utc).isoformat()


def _run_command(command: List[str], env: Optional[dict] = None) -> subprocess.CompletedProcess:
    """Shell out to a command; inherit environment plus overrides."""
    import os
    merged_env = {**os.environ, **(env or {})}
    return subprocess.run(
        command,
        env=merged_env,
        capture_output=True,
        text=True,
    )


def run_pipeline(
    tasks: Dict[str, Task],
    env: Optional[dict] = None,
    manifest_path: Optional[Path] = None,
) -> dict:
    """Execute tasks in topological order with retries.

    Returns a manifest dict describing each task's result.
    Raises RuntimeError if any task ultimately fails.
    """
    order = topological_sort(tasks)
    results: Dict[str, dict] = {}
    failed_tasks: set = set()

    for name in order:
        task = tasks[name]

        # Skip if any dependency failed
        skipped_deps = [d for d in task.depends_on if d in failed_tasks]
        if skipped_deps:
            logger.warning(
                "SKIP task=%s reason=dependency_failed skipped_deps=%s",
                name,
                skipped_deps,
            )
            results[name] = {
                "status": "SKIPPED",
                "reason": f"dependency failed: {skipped_deps}",
                "started_at": None,
                "finished_at": None,
                "duration_s": None,
                "attempts": 0,
                "stdout": "",
                "stderr": "",
            }
            failed_tasks.add(name)
            continue

        started_at = _now_iso()
        logger.info("START task=%s command=%s", name, task.command)

        last_result = None
        attempt = 0
        for attempt in range(1, task.max_retries + 2):  # +2: attempts = retries+1 runs
            logger.info("RUN task=%s attempt=%d/%d", name, attempt, task.max_retries + 1)
            t0 = time.monotonic()
            last_result = _run_command(task.command, env=env)
            duration = time.monotonic() - t0

            if last_result.returncode == 0:
                logger.info(
                    "SUCCESS task=%s attempt=%d duration_s=%.2f",
                    name,
                    attempt,
                    duration,
                )
                break
            else:
                logger.warning(
                    "FAILED task=%s attempt=%d returncode=%d stderr=%s",
                    name,
                    attempt,
                    last_result.returncode,
                    last_result.stderr[:400],
                )
                if attempt <= task.max_retries:
                    delay = task.retry_delay * (2 ** (attempt - 1))
                    logger.info("RETRY task=%s wait_s=%.1f", name, delay)
                    time.sleep(delay)

        finished_at = _now_iso()
        success = last_result is not None and last_result.returncode == 0

        results[name] = {
            "status": "SUCCEEDED" if success else "FAILED",
            "started_at": started_at,
            "finished_at": finished_at,
            "duration_s": round(duration, 3),
            "attempts": attempt,
            "stdout": (last_result.stdout or "")[:2000],
            "stderr": (last_result.stderr or "")[:2000],
        }

        if not success:
            failed_tasks.add(name)
            logger.error(
                "TASK_FAILED task=%s after %d attempt(s)", name, attempt
            )

    manifest = {
        "run_id": f"wl-{int(time.time())}",
        "started_at": results[order[0]]["started_at"] if order else None,
        "finished_at": results[order[-1]]["finished_at"] if order else None,
        "tasks": results,
    }

    if manifest_path:
        manifest_path.parent.mkdir(parents=True, exist_ok=True)
        manifest_path.write_text(json.dumps(manifest, indent=2))
        logger.info("MANIFEST written to %s", manifest_path)

    failed = [n for n, r in results.items() if r["status"] == "FAILED"]
    if failed:
        raise RuntimeError(f"Pipeline failed. Failed tasks: {failed}")

    return manifest
