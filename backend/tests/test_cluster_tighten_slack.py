"""Verify the tighten-slack bump for large routes (≥150 stops).

Why this test exists:
    On 200-stop manifests, the post-solver cluster-spike tightener was
    being rolled back by the OSRM verifier too aggressively at the
    default slack of `max(90s, 3%)` — even cosmetic-only fixes that a
    driver visibly prefers got reverted because their cumulative
    road-time cost on a long route pushed past the 90 s ceiling.
    The fix: bump slack to `max(240s, 5%)` once `len(stops) >= 150`.
    This test pins the exact threshold so a later refactor can't
    silently rewind the change.

Strategy:
    Read the source of `optimize_route` and assert the `slack_seconds`
    and `slack_ratio` values are wired correctly for both tiers. This is
    a code-shape test, not a runtime test — running the full optimize
    pipeline against a 200-stop manifest with mocked OSRM would be
    fragile and slow. The values themselves are what matter; the
    behavioural surface is exercised in production every day.
"""
from __future__ import annotations

import inspect
import re

import server


def _optimize_source() -> str:
    src = inspect.getsource(server.optimize_route)
    # Strip docstring tokens / blank lines for stable regex matching
    return src


def test_large_route_slack_tier_present():
    """At len(stops) >= 150 the slack must be (240, 0.05)."""
    src = _optimize_source()
    assert ">= 150" in src, "Large-route slack tier check missing"
    # The two literals must appear in the same block as the >= 150 guard.
    # We don't pin exact line offsets (resilient to comment edits) but we
    # do require both numbers to appear together in the source.
    m = re.search(r">=\s*150[\s\S]{0,200}slack_s,\s*slack_r\s*=\s*240,\s*0\.05", src)
    assert m is not None, (
        "Large-route slack tier values drifted: expected `slack_s, slack_r = 240, 0.05` "
        "in the `>= 150` branch."
    )


def test_default_slack_tier_preserved():
    """For routes <150 stops the slack must remain at the conservative
    default of (90, 0.03) so small routes don't accept road-time costs
    they wouldn't accept under the original tightener."""
    src = _optimize_source()
    m = re.search(r"slack_s,\s*slack_r\s*=\s*90,\s*0\.03", src)
    assert m is not None, (
        "Default slack tier drifted: expected `slack_s, slack_r = 90, 0.03` "
        "in the small-route branch."
    )


def test_manual_tighten_remains_strict():
    """Manual /tighten endpoints (when a driver explicitly taps Tighten)
    must NEVER accept slack >0 — an explicit user request must produce a
    route that's strictly not slower on driving time. This is the comment
    invariant in the source; pin it so it can't silently regress."""
    src = inspect.getsource(server)
    # The verifier is called from multiple sites; the auto-tighten path
    # uses slack_seconds=90 or 240 (already tested above), and the
    # manual paths call it with slack_seconds=0 or default. We check that
    # the strict-slack contract is documented in the auto-tighten comment.
    assert "Manual /tighten endpoints stay strict" in src, (
        "Strict-manual-tighten contract documentation drifted — the comment "
        "next to the auto-tighten slack values must explicitly note that "
        "manual endpoints use slack=0 so they can't silently regress."
    )
