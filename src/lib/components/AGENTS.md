# Dashboard UI

Render typed data and actions from [dashboard controllers](../dashboard/AGENTS.md). Keep API calls and shared state there. Keep pure display helpers near their components.

## Interaction contracts

- `dashboard/DashboardWorkspace.svelte` composes the header, settings, creation and empty state. Lead with 「今日あと使える金額」. Show today's entry action only when today falls in the selected period. Keep `BudgetSummary` and its `budget/` panels stable across loading, errors and viewport changes.
- `PeriodCalendar` uses native day buttons and roving focus. 「今日へ戻る」 moves focus without opening an entry. Keep this calendar separate from the form range picker.
- `PeriodRangePicker` is controlled. The caller owns raw text, validation and submission. Preserve invalid text, partial selection and same-day completion through `PeriodRangeCalendar` and `period-range-selection.ts`.
- `ResponsiveActionPanel` uses a Dialog sheet through 760px and native `details` above it. Preserve open state and drafts across hydration and resize. Keep boundary confirmation above the settings sheet.
- Keep the date key inside `DayEntryModal`. Block dismissal while saving, allow new draft edits and restore focus according to the close reason. Keep history edits scoped to the current modal and row.

## Shared controls and styles

- Use project-owned [UI controls](ui/AGENTS.md). Only `ui/**` imports `bits-ui`. Preserve native attributes, refs, Japanese labels, keyboard focus, reduced motion and existing Playwright hooks.
- Shared UI owns controls and surfaces. Scoped CSS owns feature layout, input groups and business feedback. Remove replaced declarations and their state and responsive variants together.

Run `pnpm check` for component wiring, focused unit tests for helpers and container E2E for interaction changes. Preserve `budget-summary-structure.test.ts` and follow [Styling verification](../../../CONTRIBUTING.md#styling-verification) for visual changes.
