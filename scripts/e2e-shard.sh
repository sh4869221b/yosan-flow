#!/usr/bin/env bash
set -euo pipefail

# Split by file time, keeping all tests from a file together. New and renamed
# files automatically run on shard 1 via the complement of shard 2's filter.
case "${1:-}" in
  1) filter=--grep-invert ;;
  2) filter=--grep ;;
  *) echo "Expected shard 1 or 2" >&2; exit 2 ;;
esac

# Longest files first to the lighter shard, using median file times from
# Actions runs 50633446082, 50572755847 and 50566970491.
second_shard=(
  dashboard
  dashboard-basic-controls
  dashboard-budget-settings
  dashboard-create-period
  dashboard-cross-mutation-races
  dashboard-day-entry-add-edit
  dashboard-day-entry-delete-recalculation
  dashboard-day-entry-mobile-controls
  dashboard-dialog-adapters
  dashboard-history-surface
  dashboard-mobile-action-sheets
  dashboard-period-labels
  dashboard-range-settings
  dashboard-resume-review
  dashboard-shell
  dashboard-today-action
  dashboard-yen-boundaries
  framework-error-retry
)
# Playwright includes the spec filename before the test title in grep input.
pattern=$(IFS='|'; printf '^\s*(%s)\.spec\.ts\s' "${second_shard[*]}")
exec bash scripts/e2e-container.sh "$filter" "$pattern"
