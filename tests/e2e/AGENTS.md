# Playwright E2E

## Run and seed

- From a checkout free of secret env files, run `pnpm test:e2e tests/e2e/dashboard-integrated-flow.spec.ts` or substitute the affected spec. Run `pnpm test:e2e` for broad workflow changes. See [Container E2E](../../tooling/ci/container-e2e.md) for Docker/BuildKit and local rootless Podman.
- Use `test:e2e:worker` only from the shared runner (local container or hosted Ubuntu). Keep prebuilt mode in CI. Each shard uses one worker, isolated local D1 migrations with cf and Vite preview in `e2e` mode. Preserve failure traces, screenshots and reports before another run clears them.
- Use `configureDashboardDayEntryE2E()` for serial day-entry specs and reset before each test. Seed via `helpers/db.ts` using `seedPeriod` and `postDayAdd` for the current epoch.
- Keep `dashboard-shared.ts` aligned with the [reset route](../../src/routes/AGENTS.md#e2e-reset). Send the test token and verify zero counts for histories, totals and periods. Receipts are cleared but have no response count.

## Synchronization and selectors

- After full navigation or reload, wait for `waitForDashboardReady(page)` before input, focus, keyboard or router interaction unless a helper already waits. Preserve intentional pre-hydration and SSR checks.
- Match requests by method and exact absolute URL. Use `page.route`, `route.fetch`, `route.fulfill` and `Promise.withResolvers()` to control settlement. Assert state while blocked and after release. Stale results must preserve newer selections, sessions, drafts, errors and summaries.
- Prefer `getByRole` and `getByLabel` for controls. Keep existing `data-testid` hooks for dynamic dates, amounts and structure. Scope history assertions to the modal and row.
