"""
Pure-TSP courier sequencing service powered by PyVRP's Hybrid Genetic Search.

Single vehicle, no time windows, no capacity constraint. The sole objective is
to minimise the total driving time (OSRM travel-time matrix) plus per-stop
service time, producing the fastest possible drop-off sequence.

The class is deliberately self-contained and stateless between solves so it can
be safely reused from request handlers or background workers.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Hashable, Sequence

import numpy as np
from pyvrp import Model
from pyvrp.stop import MaxRuntime

logger = logging.getLogger(__name__)


# When no client declares a `delivery` demand, PyVRP operates with a
# zero-dimension load vector — so the vehicle's capacity must also be the
# empty list. This effectively disables the capacity constraint, which is
# exactly what a pure-TSP objective wants.
_UNCAPPED_CAPACITY: list[int] = []


@dataclass(frozen=True)
class DeliveryStop:
    """One delivery in the route. Coordinates are optional — PyVRP only needs
    them when no explicit edge is provided; we always provide edges from the
    OSRM matrix, so the placeholders below are harmless."""

    stop_id: Hashable
    service_duration: int  # seconds spent at the stop (non-negative)
    x: float = 0.0
    y: float = 0.0


class PyVRPTspSolver:
    """Sequences a list of delivery stops for a single driver (pure TSP).

    Typical usage:
        solver = PyVRPTspSolver(max_runtime_seconds=2)
        ordered_ids = solver.solve(
            depot=DeliveryStop("DEPOT", service_duration=0),
            stops=[DeliveryStop("A", 60), DeliveryStop("B", 45), ...],
            time_matrix=osrm_seconds_matrix,  # (N+1, N+1) int ndarray
        )
    """

    def __init__(
        self,
        max_runtime_seconds: float = 2.0,
        seed: int = 0,
        display: bool = False,
    ) -> None:
        if max_runtime_seconds <= 0:
            raise ValueError("max_runtime_seconds must be positive")
        self._max_runtime = float(max_runtime_seconds)
        self._seed = int(seed)
        self._display = bool(display)

    # ------------------------------------------------------------------ public

    def solve(
        self,
        depot: DeliveryStop,
        stops: Sequence[DeliveryStop],
        time_matrix: np.ndarray,
    ) -> list[Hashable]:
        """Return stop_ids in the optimal visit order (depot NOT included).

        `time_matrix[i][j]` is the travel time in seconds from node i to node
        j, where index 0 is the depot and indices 1..N match `stops` order.
        """
        if not stops:
            return []

        matrix = self._validate_matrix(time_matrix, expected_dim=len(stops) + 1)
        model = self._build_model(depot, stops, matrix)

        result = model.solve(
            stop=MaxRuntime(self._max_runtime),
            seed=self._seed,
            display=self._display,
        )

        if not result.is_feasible():
            logger.warning(
                "PyVRP returned an infeasible solution for %d stops (cost=%s)",
                len(stops),
                result.cost(),
            )

        return self._extract_sequence(result, stops)

    # ---------------------------------------------------------------- internal

    @staticmethod
    def _validate_matrix(matrix: np.ndarray, expected_dim: int) -> np.ndarray:
        if matrix.ndim != 2 or matrix.shape[0] != matrix.shape[1]:
            raise ValueError(f"time_matrix must be square 2D, got {matrix.shape}")
        if matrix.shape[0] != expected_dim:
            raise ValueError(
                f"time_matrix dimension {matrix.shape[0]} does not match "
                f"depot + stops count {expected_dim}"
            )
        # Cast once up-front so PyVRP never sees numpy scalar types in the hot
        # loop, and clamp negatives defensively.
        return np.ascontiguousarray(np.maximum(matrix, 0), dtype=np.int64)

    def _build_model(
        self,
        depot: DeliveryStop,
        stops: Sequence[DeliveryStop],
        matrix: np.ndarray,
    ) -> Model:
        model = Model()

        depot_node = model.add_depot(x=depot.x, y=depot.y)

        # One vehicle, effectively unbounded capacity, objective = duration.
        # unit_distance_cost=0 + unit_duration_cost=1 makes the solver minimise
        # total time (travel + service) irrespective of raw distance.
        model.add_vehicle_type(
            num_available=1,
            capacity=_UNCAPPED_CAPACITY,
            start_depot=depot_node,
            end_depot=depot_node,
            unit_distance_cost=0,
            unit_duration_cost=1,
        )

        client_nodes = [
            model.add_client(
                x=s.x,
                y=s.y,
                service_duration=max(int(s.service_duration), 0),
            )
            for s in stops
        ]

        # Node order: [depot, client_1, ..., client_N]. Pass duration as the
        # edge's distance too so the solver always has a consistent metric.
        nodes = [depot_node, *client_nodes]
        n = len(nodes)
        for i in range(n):
            row = matrix[i]
            for j in range(n):
                if i == j:
                    continue
                t = int(row[j])
                model.add_edge(nodes[i], nodes[j], distance=t, duration=t)

        return model

    @staticmethod
    def _extract_sequence(result, stops: Sequence[DeliveryStop]) -> list[Hashable]:
        routes = result.best.routes()
        if not routes:
            return []

        # PyVRP's `route.visits()` yields indices into the solver's *global*
        # location list. Depots are laid out first (indices 0 .. D-1) and the
        # N clients follow (indices D .. D+N-1), preserving the insertion
        # order we used in `_build_model`. We therefore only need to subtract
        # the number of depots (always 1 here) to recover the 0-based index
        # into the caller's `stops` list.
        n_stops = len(stops)
        depot_offset = 1

        # Pure TSP ⇒ exactly one route; defensively flatten if PyVRP ever
        # returns more (e.g. because capacity was somehow binding).
        sequence: list[Hashable] = []
        for route in routes:
            for global_idx in route.visits():
                stop_idx = global_idx - depot_offset
                if 0 <= stop_idx < n_stops:
                    sequence.append(stops[stop_idx].stop_id)
        return sequence
