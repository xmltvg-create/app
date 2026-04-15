"""
Timefold VRP Solver — Java-powered constraint optimization for delivery routing.
Uses Timefold (formerly OptaPlanner) with the Python SDK wrapping the Java engine.
"""
import os
import math
from dataclasses import dataclass, field
from typing import List, Optional, Annotated

os.environ.setdefault("JAVA_HOME", "/usr/lib/jvm/java-17-openjdk-arm64")

from timefold.solver import SolverFactory
from timefold.solver.config import (
    SolverConfig,
    ScoreDirectorFactoryConfig,
    TerminationConfig,
    Duration,
)
from timefold.solver.domain import (
    planning_solution,
    planning_entity,
    planning_list_variable,
    planning_id,
    problem_fact_collection_property,
    value_range_provider,
    planning_entity_collection_property,
    planning_score,
)
from timefold.solver.score import (
    HardSoftScore,
    ConstraintFactory,
    constraint_provider,
    Joiners,
)


# ── Domain Model ──────────────────────────────────────────────────────────────

@dataclass
class TfLocation:
    id: str
    latitude: float
    longitude: float
    order: int = 0  # original order for mapping back

    def distance_to(self, other: 'TfLocation') -> float:
        """Haversine distance in km."""
        R = 6371.0
        lat1, lon1 = math.radians(self.latitude), math.radians(self.longitude)
        lat2, lon2 = math.radians(other.latitude), math.radians(other.longitude)
        dlat = lat2 - lat1
        dlon = lon2 - lon1
        a = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
        return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


@planning_entity
@dataclass
class TfVehicle:
    id: Annotated[str, planning_id]
    depot: TfLocation
    visits: Annotated[
        list[TfLocation],
        planning_list_variable
    ] = field(default_factory=list)

    def total_distance(self) -> float:
        if not self.visits:
            return 0.0
        dist = self.depot.distance_to(self.visits[0])
        for i in range(len(self.visits) - 1):
            dist += self.visits[i].distance_to(self.visits[i + 1])
        return dist


@planning_solution
@dataclass
class TfVrpSolution:
    locations: Annotated[
        list[TfLocation],
        problem_fact_collection_property,
        value_range_provider
    ]
    vehicles: Annotated[
        list[TfVehicle],
        planning_entity_collection_property
    ]
    score: Annotated[
        HardSoftScore, planning_score
    ] = field(default=None)


# ── Constraints ───────────────────────────────────────────────────────────────

@constraint_provider
def vrp_constraints(cf: ConstraintFactory):
    return [
        minimize_total_distance(cf),
    ]


def minimize_total_distance(cf: ConstraintFactory):
    """Soft penalty: minimize the total travel distance across all vehicles."""
    return (
        cf.for_each(TfVehicle)
        .penalize(HardSoftScore.ONE_SOFT, lambda vehicle: int(vehicle.total_distance() * 1000))
        .as_constraint("minimize_distance")
    )


# ── Public API ────────────────────────────────────────────────────────────────

def timefold_optimize(
    stops: List[dict],
    distance_matrix: List[List[float]],
    start_index: int = 0,
    time_limit_seconds: int = 10,
) -> List[dict]:
    """
    Run Timefold VRP solver on the given stops.
    Returns stops reordered by the optimized route.
    """
    # Build locations
    locations = []
    for i, stop in enumerate(stops):
        loc = TfLocation(
            id=stop.get("id", str(i)),
            latitude=stop["latitude"],
            longitude=stop["longitude"],
            order=i,
        )
        locations.append(loc)

    # Depot = start location
    depot = locations[start_index]

    # Visits = all stops except the depot
    visits = [loc for i, loc in enumerate(locations) if i != start_index]

    # Single vehicle (TSP)
    vehicle = TfVehicle(id="driver-1", depot=depot)

    # Build the solution
    problem = TfVrpSolution(
        locations=visits,
        vehicles=[vehicle],
    )

    # Configure solver
    solver_config = SolverConfig(
        solution_class=TfVrpSolution,
        entity_class_list=[TfVehicle],
        score_director_factory_config=ScoreDirectorFactoryConfig(
            constraint_provider_function=vrp_constraints,
        ),
        termination_config=TerminationConfig(
            spent_limit=Duration(seconds=time_limit_seconds),
        ),
    )

    solver = SolverFactory.create(solver_config).build_solver()
    solution = solver.solve(problem)

    # Extract the optimized order
    optimized_visits = solution.vehicles[0].visits

    # Map back to original stops: depot first, then optimized visits
    result = [stops[start_index]]
    for visit in optimized_visits:
        result.append(stops[visit.order])

    return result
