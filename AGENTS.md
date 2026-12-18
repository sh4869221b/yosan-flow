# yosan-flow

Yosan Flow is a SvelteKit budget dashboard on Cloudflare Workers and D1. The main question is how much the user can spend today within the selected budget period.

## Before editing

Read the relevant sections of [README.md](README.md) and [CONTRIBUTING.md](CONTRIBUTING.md), plus every `AGENTS.md` along each target path. The closest instructions take precedence in that subtree. For UI changes, consult the flows and focus rules in [DESIGN.md](DESIGN.md).

| Change                                     | Start here                                                              |
| ------------------------------------------ | ----------------------------------------------------------------------- |
| Page load, navigation, HTTP contracts      | [src/routes](src/routes/AGENTS.md)                                      |
| Client state, requests, drafts and races   | [src/lib/dashboard](src/lib/dashboard/AGENTS.md)                        |
| Forms, calendars, dialogs and shared UI    | [src/lib/components](src/lib/components/AGENTS.md)                      |
| Validation, Effect errors and telemetry    | [src/lib/server](src/lib/server/AGENTS.md)                              |
| Summary calculations, updates and replay   | [Services](src/lib/server/services/AGENTS.md)                           |
| Repositories, atomic writes and migrations | [Database](src/lib/server/db/AGENTS.md)                                 |
| Choosing tests and fixtures                | [tests](tests/AGENTS.md)                                                |
| CI, E2E runner and PR previews             | [Workflows](.github/workflows/AGENTS.md) · [Scripts](scripts/AGENTS.md) |
| Dot expense queue consumer                 | [Queue contract and tests](tooling/dot-expense/README.md)               |

## Shared contracts

- Periods include both endpoints in JST and may cross months. Scope totals and histories by `periodId` / `budget_period_id`, adding date for a day and history ID for a row. Avoid month/day compatibility routes and category analysis unless requested.
- Today's spending changes today's usage and remaining amount without changing today's bonus or adjustment. Include it in pace calculations starting tomorrow. A future period has no current-day allowance.
- Keep yen inputs and spending totals within the nonnegative safe-integer range. Reject invalid values without rounding or truncating.
- Use English identifiers and Japanese product text. Import shared modules with `#lib/` and explicit `.ts` or `.svelte` extensions. SvelteKit configuration lives in `vite.config.ts`.
- Keep the light theme, semantic tokens, `@theme inline static` aliases and full Preflight in `src/app.css`. Import it once in the root layout. Follow [Styling migration](CONTRIBUTING.md#styling-migration) for shared UI and token changes.

## Development and checks

- Use Node from `.node-version` and pnpm from `package.json#packageManager`. Reference these files in docs and report workflow mismatches. Use package scripts or `pnpm exec`. Get approval before adding runtime dependencies.
- Use `pnpm dev` for local D1 or `YOSAN_FLOW_FORCE_IN_MEMORY_DEV=1 pnpm dev` for UI work without D1. Built Workers require `DB`.
- Start with [focused tests](tests/AGENTS.md). See [Verification](CONTRIBUTING.md#verification) for CI commands and the [CI allowlist](tooling/ci/README.md) for E2E skips.
- Keep credentials, local env files, D1 state, `.wrangler`, `.tmp-*`, `test-results` and `playwright-report` out of commits.

## Database and deployment

- Keep application queries behind Drizzle repositories and the guarded day-entry writer. Keep the E2E reset token local to tests and preserve its checks.
- Follow [migration policy](CONTRIBUTING.md#migration-policy). Generate from `src/lib/server/db/schema.ts` and apply with the matching D1 migration script. Keep guidance outside the [immutable migration tree](tests/migrations/AGENTS.md). Never bootstrap schema at runtime or replay `0002` on existing data.
- For authorized [deployments](CONTRIBUTING.md#cloudflare-deployments), verify Access and the target D1, follow the [cutover runbook](tooling/database/day-entry-cutover.md) when applicable, then migrate and deploy with matching environment scripts. Never use bare `wrangler deploy`. After binding changes [regenerate both Worker type files](CONTRIBUTING.md#setup).
