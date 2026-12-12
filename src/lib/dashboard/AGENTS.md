# Dashboard controllers

- `page-controller.svelte.ts` composes period, day-entry and history state from a page-data getter. Share one `PeriodSummaryRevision` across all three.
- Keep rune state and UI actions in `.svelte.ts`. Use ordinary `.ts` for Effect workflows, trackers and reconciliation. Use `api-urls.ts`, `fetch-json.ts` and the `controller-types.ts` page-type bridge.
- Start Effects through `runClientEffect`. Release saving flags and queue slots in finalizers, including on interruption.

## Publishing async results

- `period-summary-revision.ts` queues mutations per period. Consecutive adds may overlap. History and period changes run exclusively. Preserve queued handoff so the prior result can publish before the next operation captures its revision.
- Check the relevant period, date, modal generation, request and mutation sequences, and summary revision before updating state. Apply the same ownership checks to retained offscreen results in `retained-history-store.ts`.
- Reconcile configuration, spending revision and completeness before replacing a summary. Refetch when ambiguous. Keep the selected row, visible history and summary consistent, including after the last history is deleted.

## Drafts and recovery

- Keep budget and range drafts and errors independent. A full PUT combines the edited field with the **committed** values of the other fields. Route a boundary proposal to confirmation.
- Keep raw input until validation. Use `yen-input.ts` so empty input stays distinct from zero. `day-entry-draft-store.ts` keys drafts by period and date for the page lifetime. Reuse the same save key for a retry of that revision. Clear only the submitted revision on success.
- After successful creation with failed refresh, retain `createdPeriodId`. A day save returning 204 also succeeded. In both cases retry only the missing reads.
- On resume or reconnect, refresh the period list, selected summary, open history and JST date without discarding edits or stealing focus.

Use focused race, interruption and recovery unit tests, `pnpm check` for rune wiring and browser tests for visible transitions. Preserve the module boundaries in `dashboard-controller-structure.test.ts`.
