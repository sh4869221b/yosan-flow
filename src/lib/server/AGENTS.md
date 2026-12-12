# Server boundaries

- Parse HTTP input once in `validation/`. Keep reusable rules in `domain/`, JST date helpers in `time/`, workflows in [services](services/AGENTS.md) and storage checks in [db](db/AGENTS.md).
- Validate stored dates and yen at the persistence boundary. Use `domain/yen.ts` for safe arithmetic, including replay and period totals. Preserve `YEN_TOTAL_OUT_OF_RANGE` for unsafe totals.
- Keep repository and service errors close to their owners. Add a distinct error only when callers need a different response or stable code.

## Effects and telemetry

- Return Effects from services. Use `toEffectError` for unknown failures and `runApiEffect` at the page or API boundary. Preserve typed failures for `toApiErrorResponse`. Defects and interruptions, including finalizer failures, remain internal errors.
- Use [observability](observability/AGENTS.md) for mutation events and tracing. Resolve tracing per request, outside the D1 service cache.
- Follow the [README privacy contract](../../../README.md). Use allowlisted events, route templates and span attributes. Never copy amounts, IDs, dates, user input, headers, bodies, SQL, bound values or raw errors into application logs or custom spans. Keep internal causes out of responses.

Check domain rules with unit tests and the HTTP boundary with integration tests. Run `pnpm test:coverage` for server/API behavior changes as described in [Verification](../../../CONTRIBUTING.md#verification).
