"""Modular CP-SAT scheduling engine package."""
from backend.faculty_preferences import (  # noqa: F401
    faculty_time_penalty,
    normalize_faculty_preferences,
)
from backend.solver.hard_constraints import apply_hard_constraints
from backend.solver.runner import run_scheduler
from backend.solver.soft_objectives import (
    build_objective,
    faculty_time_scale,
    normalize_preferred_rooms,
    objective_time_scale,
    placement_objective_cost,
    preferred_room_penalty,
    preferred_time_scale,
)
from backend.solver.variables import (
    _expand_spec_sessions,
    _is_spec_assignment,
    _locked_occupancy,
    _residual_assignments,
    compatible_rooms,
    expand_sessions,
    valid_starts,
)

__all__ = [
    "apply_hard_constraints",
    "build_objective",
    "compatible_rooms",
    "expand_sessions",
    "faculty_time_scale",
    "normalize_preferred_rooms",
    "objective_time_scale",
    "placement_objective_cost",
    "preferred_room_penalty",
    "preferred_time_scale",
    "run_scheduler",
    "valid_starts",
]
