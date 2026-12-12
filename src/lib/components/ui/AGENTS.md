# Shared UI primitives

- Forward native props, events and bindable refs. Merge caller classes with `cn` and reuse Button variants. Leave business state, validation and API calls to callers.
- [Dialog and AlertDialog](../../../../CONTRIBUTING.md#dialog-ui-maintenance) content owns one portal and overlay each. Keep the inclusive 760px sheet breakpoint, alert stacking, caller-controlled dismissal and immediate focus recovery.
- [RangeCalendar](../../../../CONTRIBUTING.md#range-calendar-maintenance) forwards value, placeholder and start/end/complete callbacks. Keep Japanese labels and partial or same-day selection logic in the business adapter.
- For [upstream updates](../../../../CONTRIBUTING.md#basic-ui-maintenance), use the records in `tooling/shadcn/` and compare in a disposable directory. Never run shadcn `init` here or overwrite the theme, Button or dependency tree.

Check the affected controls with `dashboard-basic-controls`, `dashboard-dialog-adapters` or `period-range-picker` under `tests/e2e/`.
