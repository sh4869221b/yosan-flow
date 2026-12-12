# Repositories and D1

Use typed Drizzle builders and bind values. Keep raw D1 preparation and execution inside the day-entry writer family allowed by `tests/unit/non-migration-drizzle-guard.test.ts`. Keep D1 and in-memory behavior aligned for ownership, ordering, errors and deletion.

## Writes

- In `budget-period-write-d1.ts`, recheck overlap, linkage and displaced entries in the conditional write. Preflight alone cannot protect concurrent changes. Classify a rejected write from fresh reads without retrying it.
- In `budget-period-boundary-d1.ts`, update both linked periods in one conditional statement. Success changes two rows. A conditional miss changes none.
- Use `day-entry-writer.ts` for day commands. Compile statements without executing them early. Submit one atomic batch and keep result positions aligned with the writer. Do not compose single-table mutations.
- Add/overwrite checks matching period, date, amount and mode. Assign per-day `write_order` inside the batch and persist history, total and any retry receipt together. Preserve the range and safe-yen checks in the write.
- In `day-entry-replay-sql.ts`, keep guarded replay and total changes before the target edit/delete. The final mutation's affected-row count determines success. Order by `write_order` with `rowid` as tie-breaker, including legacy rows with null IDs. Remove the total when the last history disappears.

## Schema and verification

- Follow [Migration policy](../../../../CONTRIBUTING.md#migration-policy). Edit `schema.ts`, run `pnpm db:generate --name <name>` and review SQL, snapshot and journal together. Use `db:generate:custom` for data-only SQL. Preserve legacy files, the no-op baseline, keys, indexes, rowids and replay order.
- Run `pnpm db:verify` for fresh and legacy upgrades, then affected integration tests and `pnpm check:ci`. Review migration history before local apply. Stop if existing data lacks either legacy migration record. Never use a reset to simulate an upgrade.
- Exercise SQL changes against SQLite and local D1. Check rollback, ordering, scoping and D1 limits. See [SQL ownership](../../../../tooling/database/sql-usage.md) and the [history cutover](../../../../tooling/database/day-entry-cutover.md).
