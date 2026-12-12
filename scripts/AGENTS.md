# Repository scripts

- Classify the [complete PR diff](../.github/workflows/AGENTS.md) using NUL-delimited paths and both rename endpoints. Fail on incomplete history.
- [Container E2E](../tooling/ci/container-e2e.md) must preserve literal arguments, host dependency isolation and same-container build verification. Report missing timings as unavailable.
- Check [Fallow](../tooling/fallow/README.md) exits and reports for new findings, stale entries and degraded analysis.
- Recheck [PR state](../tooling/ci/pr-preview.md) before deployment and cleanup. Derive [read-only diagnostics](../tooling/database/day-entry-cutover.md) from the migration's order plan.
