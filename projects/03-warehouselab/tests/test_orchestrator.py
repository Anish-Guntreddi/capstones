"""Unit tests for the WarehouseLab orchestrator.

These tests run WITHOUT dbt or Postgres — all dbt commands are mocked.
"""
from __future__ import annotations

import sys
import os

# Ensure project root is in path so 'orchestrator' package is importable
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest
from unittest.mock import MagicMock, patch

from orchestrator.dag import Task, topological_sort, CycleError
from orchestrator.runner import run_pipeline


# ---------------------------------------------------------------------------
# Topological sort tests
# ---------------------------------------------------------------------------

class TestTopologicalSort:
    def test_empty_dag(self):
        assert topological_sort({}) == []

    def test_single_task_no_deps(self):
        tasks = {"a": Task(name="a", command=["echo", "a"])}
        assert topological_sort(tasks) == ["a"]

    def test_linear_chain(self):
        tasks = {
            "a": Task(name="a", command=["echo", "a"]),
            "b": Task(name="b", command=["echo", "b"], depends_on=["a"]),
            "c": Task(name="c", command=["echo", "c"], depends_on=["b"]),
        }
        result = topological_sort(tasks)
        assert result.index("a") < result.index("b")
        assert result.index("b") < result.index("c")

    def test_diamond_deps(self):
        """a → b, a → c, b → d, c → d"""
        tasks = {
            "a": Task(name="a", command=["echo", "a"]),
            "b": Task(name="b", command=["echo", "b"], depends_on=["a"]),
            "c": Task(name="c", command=["echo", "c"], depends_on=["a"]),
            "d": Task(name="d", command=["echo", "d"], depends_on=["b", "c"]),
        }
        result = topological_sort(tasks)
        assert result.index("a") < result.index("b")
        assert result.index("a") < result.index("c")
        assert result.index("b") < result.index("d")
        assert result.index("c") < result.index("d")

    def test_independent_tasks_all_present(self):
        tasks = {
            "x": Task(name="x", command=["echo", "x"]),
            "y": Task(name="y", command=["echo", "y"]),
        }
        result = topological_sort(tasks)
        assert set(result) == {"x", "y"}

    def test_cycle_raises(self):
        tasks = {
            "a": Task(name="a", command=["echo", "a"], depends_on=["b"]),
            "b": Task(name="b", command=["echo", "b"], depends_on=["a"]),
        }
        with pytest.raises(CycleError):
            topological_sort(tasks)

    def test_self_cycle_raises(self):
        tasks = {
            "a": Task(name="a", command=["echo", "a"], depends_on=["a"]),
        }
        with pytest.raises(CycleError):
            topological_sort(tasks)

    def test_three_way_cycle_raises(self):
        tasks = {
            "a": Task(name="a", command=["echo", "a"], depends_on=["c"]),
            "b": Task(name="b", command=["echo", "b"], depends_on=["a"]),
            "c": Task(name="c", command=["echo", "c"], depends_on=["b"]),
        }
        with pytest.raises(CycleError):
            topological_sort(tasks)

    def test_unknown_dependency_raises(self):
        tasks = {
            "a": Task(name="a", command=["echo", "a"], depends_on=["ghost"]),
        }
        with pytest.raises(ValueError, match="unknown task"):
            topological_sort(tasks)


# ---------------------------------------------------------------------------
# Runner tests (all subprocess calls are mocked)
# ---------------------------------------------------------------------------

def _make_success_result():
    r = MagicMock()
    r.returncode = 0
    r.stdout = "ok"
    r.stderr = ""
    return r


def _make_failure_result():
    r = MagicMock()
    r.returncode = 1
    r.stdout = ""
    r.stderr = "error"
    return r


class TestRunPipeline:
    def test_all_succeed(self, tmp_path):
        tasks = {
            "seed": Task(name="seed", command=["true"], max_retries=0),
            "run": Task(name="run", command=["true"], depends_on=["seed"], max_retries=0),
        }
        with patch("orchestrator.runner._run_command", return_value=_make_success_result()):
            manifest = run_pipeline(tasks, manifest_path=tmp_path / "manifest.json")

        assert manifest["tasks"]["seed"]["status"] == "SUCCEEDED"
        assert manifest["tasks"]["run"]["status"] == "SUCCEEDED"
        assert (tmp_path / "manifest.json").exists()

    def test_failing_task_skips_dependents(self, tmp_path):
        tasks = {
            "seed": Task(name="seed", command=["false"], max_retries=0),
            "run": Task(name="run", command=["true"], depends_on=["seed"], max_retries=0),
            "test": Task(name="test", command=["true"], depends_on=["run"], max_retries=0),
        }
        with patch("orchestrator.runner._run_command", return_value=_make_failure_result()):
            with pytest.raises(RuntimeError):
                run_pipeline(tasks, manifest_path=tmp_path / "manifest.json")

        # Read manifest from disk
        import json
        manifest = json.loads((tmp_path / "manifest.json").read_text())
        assert manifest["tasks"]["seed"]["status"] == "FAILED"
        assert manifest["tasks"]["run"]["status"] == "SKIPPED"
        assert manifest["tasks"]["test"]["status"] == "SKIPPED"

    def test_retry_logic_retries_n_times_then_fails(self, tmp_path):
        """A task with max_retries=2 should be attempted 3 times total."""
        call_count = {"n": 0}

        def counting_run(command, env=None):
            call_count["n"] += 1
            return _make_failure_result()

        tasks = {
            "flaky": Task(name="flaky", command=["false"], max_retries=2, retry_delay=0.0),
        }
        with patch("orchestrator.runner._run_command", side_effect=counting_run):
            with patch("orchestrator.runner.time.sleep"):  # skip actual sleep
                with pytest.raises(RuntimeError):
                    run_pipeline(tasks)

        # max_retries=2 means 1 initial + 2 retries = 3 attempts
        assert call_count["n"] == 3

    def test_retry_succeeds_on_second_attempt(self, tmp_path):
        """Task fails once then succeeds; pipeline should report SUCCEEDED."""
        results = [_make_failure_result(), _make_success_result()]
        idx = {"i": 0}

        def side_effect(command, env=None):
            r = results[idx["i"]]
            idx["i"] += 1
            return r

        tasks = {
            "flaky": Task(name="flaky", command=["echo", "hi"], max_retries=1, retry_delay=0.0),
        }
        with patch("orchestrator.runner._run_command", side_effect=side_effect):
            with patch("orchestrator.runner.time.sleep"):
                manifest = run_pipeline(tasks)

        assert manifest["tasks"]["flaky"]["status"] == "SUCCEEDED"
        assert manifest["tasks"]["flaky"]["attempts"] == 2

    def test_manifest_written_to_disk(self, tmp_path):
        tasks = {
            "a": Task(name="a", command=["true"], max_retries=0),
        }
        manifest_file = tmp_path / "sub" / "manifest.json"
        with patch("orchestrator.runner._run_command", return_value=_make_success_result()):
            run_pipeline(tasks, manifest_path=manifest_file)

        assert manifest_file.exists()
        import json
        data = json.loads(manifest_file.read_text())
        assert "run_id" in data
        assert "tasks" in data

    def test_no_tasks_returns_empty_manifest(self):
        manifest = run_pipeline({})
        assert manifest["tasks"] == {}

    def test_independent_tasks_all_succeed(self, tmp_path):
        tasks = {
            "x": Task(name="x", command=["true"], max_retries=0),
            "y": Task(name="y", command=["true"], max_retries=0),
        }
        with patch("orchestrator.runner._run_command", return_value=_make_success_result()):
            manifest = run_pipeline(tasks)
        assert manifest["tasks"]["x"]["status"] == "SUCCEEDED"
        assert manifest["tasks"]["y"]["status"] == "SUCCEEDED"
