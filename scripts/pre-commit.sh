#!/usr/bin/env bash
# Warn when backend/server.py exceeds the refactor threshold.
#
# Rationale: server.py has grown past 7.5k lines twice already and every
# fork handoff now risks context exhaustion. This hook fires as a reminder
# (NOT a block) to pull the next domain into backend/routes/ — see
# backend/routes/ROUTES.md for the split template.
#
# Install:
#   ln -sf ../../scripts/pre-commit.sh .git/hooks/pre-commit
# Or copy:
#   cp scripts/pre-commit.sh .git/hooks/pre-commit && chmod +x .git/hooks/pre-commit

set -eu

THRESHOLD=7500
SERVER_PY="backend/server.py"

[ -f "$SERVER_PY" ] || exit 0

LINES=$(wc -l < "$SERVER_PY" | tr -d ' ')

if [ "$LINES" -gt "$THRESHOLD" ]; then
  # ANSI yellow warning — stderr so it never gets eaten by commit tooling.
  printf >&2 '\n\033[33m⚠  %s is %d lines (>%d).\033[0m\n' "$SERVER_PY" "$LINES" "$THRESHOLD"
  printf >&2 '   Consider pulling the next domain into backend/routes/\n'
  printf >&2 '   See: backend/routes/ROUTES.md (pending: housenumbers, auth, stops, routing, exports)\n\n'
fi

exit 0
