# Integration fixtures

## Choose the entry point

- `api/day-entry-fixture.ts` composes in-memory repositories and `DayEntryService`. Use `runApiEffect` for service setup. Inject clocks and IDs for ordering and rollback cases.
- `api/periods-fixture.ts` injects fresh services into handler factories. Send real Requests and assert HTTP status, headers and body. Its add/overwrite helpers supply a current save key when absent. Use the unwrapped handler to test a missing key.
- For public route exports, configure the mocked `cloudflare:workers` binding via `tests/helpers/cloudflare-runtime.ts`. Setup resets it before each test. Keep tests that change this binding sequential within a file.

## Database behavior

- Create a fresh `helpers/period-d1-fake.ts` per test. Its dispatcher in `helpers/period-d1-fake-modules/` depends on SQL shape, bind positions and column order. Update affected branches and tests together. Reject unknown statements explicitly.
- Preserve period/date isolation, `write_order` with `rowid` tie-breaking and batch rollback on failure. Deleting the last history row must remove that day's total.
- Check actual SQL with `day-entry-drizzle-batch.test.ts` or `api/period-boundary-generated-sql.test.ts` (requires `sqlite3` on PATH). Use `api/period-boundary-workerd.test.ts` for D1 runtime limits. Keep remote bindings and persistence disabled.
