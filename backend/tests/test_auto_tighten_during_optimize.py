"""Regression tests for the auto-tightening pass that runs INSIDE
`/api/optimize` post-solve. The user reported that PyVRP was producing
visually fragmented routes (stop 14 sandwiched between southern stops
12-13 and 15-16), so we now run `_iterative_haversine_tighten` after the
solver and silently swap to the cleaned sequence whenever OSRM agrees
the driving time isn't worse.

These tests exercise the helper directly (no /api/optimize HTTP call) so
they're fast and don't depend on OSRM. The HTTP-level behaviour is
covered by the existing optimize integration tests.
"""
import sys
from pathlib import Path

# Make /app/backend importable when run from /app/backend/tests
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from server import _iterative_haversine_tighten, detect_cluster_spikes  # noqa: E402


def _stop(idx: int, lat: float, lng: float) -> dict:
    return {"id": f"s{idx}", "latitude": lat, "longitude": lng}


def test_screenshot_zigzag_is_resolved_by_iterative_tighten():
    """Reproduce the user's reported bug from the Beerburrum St screenshot:
    the optimised order visits 11 (north), 12-13 (south), 14 (back north),
    15-16 (south-west). After auto-tighten the spike at index of 14 should
    relocate so consecutive triplets no longer flag.

    Coordinates are approximated from the screenshot for the test — the
    exact lat/lng don't matter, only the relative geography (one northern
    point and several southern points with a single spike in the middle).
    """
    seq = [
        _stop(11, -26.7868, 153.1196),  # far NE
        _stop(12, -26.7977, 153.0986),  # S
        _stop(13, -26.7965, 153.0976),  # S (close to 12)
        _stop(14, -26.7700, 153.0985),  # way back N (the spike)
        _stop(15, -26.7912, 153.0926),  # SW
        _stop(16, -26.7943, 153.0926),  # S of 15
    ]
    initial_warnings = detect_cluster_spikes(seq)
    assert initial_warnings, "fixture must contain a real spike to fix"

    cleaned, moves = _iterative_haversine_tighten(seq)
    assert moves, "tighten should have relocated at least one spike"
    final_warnings = detect_cluster_spikes(cleaned)
    assert len(final_warnings) < len(initial_warnings)


def test_already_clean_route_is_a_no_op():
    """Monotonic west-to-east stops on the same latitude have no spikes;
    auto-tighten must not invent moves on a clean route."""
    seq = [
        _stop(i, -26.79, 153.10 + i * 0.005) for i in range(8)
    ]
    assert detect_cluster_spikes(seq) == []
    cleaned, moves = _iterative_haversine_tighten(seq)
    assert moves == []
    assert [s["id"] for s in cleaned] == [s["id"] for s in seq]


def test_tighten_terminates_under_max_passes():
    """Pathological route designed to reveal one spike at a time. Passes
    bound prevents infinite oscillation."""
    seq = [
        _stop(0, -26.78, 153.10),
        _stop(1, -26.80, 153.10),  # south spike
        _stop(2, -26.78, 153.11),
        _stop(3, -26.80, 153.11),  # south spike
        _stop(4, -26.78, 153.12),
        _stop(5, -26.80, 153.12),  # south spike
        _stop(6, -26.78, 153.13),
    ]
    cleaned, moves = _iterative_haversine_tighten(seq, max_passes=10)
    # Must converge — no exception thrown, finite moves.
    assert len(moves) <= 10
    # And the final haversine path must be no worse than the input.
    from server import _haversine_path_km
    assert _haversine_path_km(cleaned) <= _haversine_path_km(seq) + 1e-6


def test_tighten_returns_same_stops_no_loss():
    """The relocator must never drop or duplicate a stop."""
    seq = [
        _stop(11, -26.7868, 153.1196),
        _stop(12, -26.7977, 153.0986),
        _stop(13, -26.7965, 153.0976),
        _stop(14, -26.7868, 153.0985),
        _stop(15, -26.7912, 153.0926),
        _stop(16, -26.7943, 153.0926),
    ]
    cleaned, _ = _iterative_haversine_tighten(seq)
    assert sorted(s["id"] for s in cleaned) == sorted(s["id"] for s in seq)
    assert len(cleaned) == len(seq)
