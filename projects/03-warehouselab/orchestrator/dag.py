"""DAG definition and topological sort for the WarehouseLab orchestrator."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable, Dict, List, Optional


class CycleError(Exception):
    """Raised when a dependency cycle is detected in the DAG."""


@dataclass
class Task:
    """A single unit of work in the pipeline."""

    name: str
    command: List[str]
    depends_on: List[str] = field(default_factory=list)
    max_retries: int = 2
    retry_delay: float = 1.0  # seconds


def topological_sort(tasks: Dict[str, Task]) -> List[str]:
    """Return task names in a valid execution order (Kahn's algorithm).

    Raises CycleError if the dependency graph contains a cycle.
    """
    # Build in-degree map and adjacency list
    in_degree: Dict[str, int] = {name: 0 for name in tasks}
    dependents: Dict[str, List[str]] = {name: [] for name in tasks}

    for name, task in tasks.items():
        for dep in task.depends_on:
            if dep not in tasks:
                raise ValueError(f"Task '{name}' depends on unknown task '{dep}'")
            in_degree[name] += 1
            dependents[dep].append(name)

    queue = [name for name, deg in in_degree.items() if deg == 0]
    order: List[str] = []

    while queue:
        # Sort for determinism
        queue.sort()
        node = queue.pop(0)
        order.append(node)
        for downstream in dependents[node]:
            in_degree[downstream] -= 1
            if in_degree[downstream] == 0:
                queue.append(downstream)

    if len(order) != len(tasks):
        raise CycleError(
            "Dependency cycle detected in task graph. "
            f"Remaining tasks: {[n for n in tasks if n not in order]}"
        )

    return order
