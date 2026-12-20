# Choosing a test layer

Use the narrowest layer that observes the changed behavior. Cover browser workflows in Playwright and migration safety on disposable databases.

| Boundary                                                                                | Run from the repository root                                                    |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| [Unit](unit/) — rules, controller races, architecture, tooling                          | `pnpm test:unit`                                                                |
| [Integration](integration/AGENTS.md) — services, HTTP handlers, SQL and local D1        | `pnpm test:integration`                                                         |
| [Worker HTTP](worker/) — built SvelteKit routes and isolated, migrated D1               | `pnpm build && pnpm run build:pr-preview && node --test tests/worker/*.test.ts` |
| [Migration safety](migrations/AGENTS.md) — history, schema, fresh installs and upgrades | `pnpm db:verify`                                                                |
| [E2E](e2e/AGENTS.md) — built Worker, isolated D1 and browser interactions               | `pnpm test:e2e`                                                                 |

- Run a single Vitest file with `pnpm exec vitest run <path>`. Prefer direct behavioral assertions. Keep period ownership, dates, clocks, IDs and request ordering explicit.
- Preserve architecture checks, module size limits, reset guards and CI gates. `pnpm test:coverage` reports server/API unit and integration coverage separately from required checks.
- Migration, Worker and E2E tests provision their own databases. Keep developer and remote D1 state out of fixtures.
- Use the [boundary map](../tooling/ci/test-boundaries.md) when splitting mixed scenarios. Run the built Worker tests with Node. Vitest's default Workers import is a test double.

## Async unit tests

- Reuse `createSummary` and `jsonResponse` from `unit/day-entry-controller-test-fixtures.ts`. Control request order with `Promise.withResolvers()` and use `vi.waitFor` for observable transitions. Avoid fixed delays.
- Assert the relevant period, date, modal session and summary revision before and after release. For lifecycle changes, cover both response orders and failed reconciliation.
- Restore stubbed globals with `vi.unstubAllGlobals()` in `afterEach`.
