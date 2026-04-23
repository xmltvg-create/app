#!/usr/bin/env bash
# Pre-commit sanity checks.
#
# 1. Warn when backend/server.py exceeds the refactor threshold — nudges
#    toward pulling the next domain into backend/routes/ (see ROUTES.md).
# 2. Run the resume-navigation unit test — catches regressions in the
#    stop-ID-resume logic in ~50 ms before they ship to drivers.
#
# Install:
#   ln -sf ../../scripts/pre-commit.sh .git/hooks/pre-commit
# Or copy:
#   cp scripts/pre-commit.sh .git/hooks/pre-commit && chmod +x .git/hooks/pre-commit

set -eu

THRESHOLD=7500
SERVER_PY="backend/server.py"
RESUME_TEST="frontend/scripts/test-resume-navigation.js"

# ── 1. Size warning for server.py ──────────────────────────────────────────
if [ -f "$SERVER_PY" ]; then
  LINES=$(wc -l < "$SERVER_PY" | tr -d ' ')
  if [ "$LINES" -gt "$THRESHOLD" ]; then
    printf >&2 '\n\033[33m⚠  %s is %d lines (>%d).\033[0m\n' "$SERVER_PY" "$LINES" "$THRESHOLD"
    printf >&2 '   Consider pulling the next domain into backend/routes/\n'
    printf >&2 '   See: backend/routes/ROUTES.md (pending: housenumbers, auth, stops, routing, exports)\n\n'
  fi
fi

# ── 2. Unit test the resume-navigation helper (must stay green) ────────────
# Blocks the commit on failure — the logic ships to drivers via OTA and a
# regression bounces them back to stop 0 on every re-entry.
if [ -f "$RESUME_TEST" ] && command -v node >/dev/null 2>&1; then
  if ! node "$RESUME_TEST" > /dev/null 2>&1; then
    printf >&2 '\n\033[31m✗ resume-navigation unit test failed.\033[0m\n'
    printf >&2 '  Run: node %s\n' "$RESUME_TEST"
    printf >&2 '  Commit blocked. Fix the test or the helper before committing.\n\n'
    exit 1
  fi
fi

exit 0
