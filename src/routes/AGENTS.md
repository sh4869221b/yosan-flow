# Dashboard and HTTP routes

## Page

- `+page.server.ts` uses `selectDashboardPeriod` to prefer a requested match, then the active period containing today, then the latest period. Preserve the empty state, JST today, `dayEntryEpoch` and display errors.
- `+page.svelte` wires navigation, hydration, resume and focus restoration to `createDashboardPageController(() => data)`. Keep request orchestration in [dashboard](../lib/dashboard/AGENTS.md). Preserve `no-store` on page and successful API reads.

## API boundary

- Keep the `_create*Handler` factories injectable. Public handlers resolve `getApiServices()` and request tracing from Workers where needed. Do not read `event.platform`.
- Parse parameters, bodies and keys through `#lib/server/validation/`. Execute services with `runApiEffect`. Keep domain decisions in [server](../lib/server/AGENTS.md).
- Map read errors with `toApiErrorResponse`. Use `observeMutationInitialization` and `runMutationResponse` for writes. Preserve one terminal event per mutation and never repeat a committed write to refresh its response.

## Response contracts under `/api/periods`

- List GET returns `{ periods }` and the `Day-Entry-Epoch` header. POST returns the created period directly (201). Single-period GET returns the summary directly.
- PUT returns the summary. If a committed change leaves totals outside the safe range, return 200 with `period`, `summary: null`, `summaryError` and any `linkedPeriod`. A boundary proposal returns 409 with `{ error, proposal }`. Stale confirmation returns `PERIOD_UPDATE_CONFLICT`.
- Day add/overwrite share `day-entry-save.ts`. Require `Idempotency-Key` as `<current epoch>.<nonce>`. Missing or stale epoch returns 412, invalid nonce 400 and conflicting reuse 409. Return the summary (200) or an empty 204 if only the post-save read failed.
- History GET returns `{ periodId, date, histories }`. PATCH and DELETE return `{ summary, histories }` after refreshing both.

## E2E reset

`api/__test/reset/+server.ts` is the sole direct-Drizzle route. Return 404 when no token is configured, 403 when the header fails to match and 500 when DB is missing. Delete receipts, histories, daily totals and periods in that order, retaining the epoch. Keep the structured log and before/after counts aligned with [dashboard-shared.ts](../../tests/e2e/dashboard-shared.ts).

Check handlers with `pnpm test:integration`. For reset changes include `reset-guards.test.ts` and the container E2E setup path.
