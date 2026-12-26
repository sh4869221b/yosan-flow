export { PeriodNotFoundError } from "#lib/server/db/budget-period-types.ts";

export class DateOutOfPeriodError extends Error {
  // fallow-ignore-next-line unused-class-member -- Read dynamically by effect/result.ts for the stable API error contract.
  readonly code = "DATE_OUT_OF_PERIOD";

  constructor(date: string, periodId: string) {
    super(`Date ${date} is outside period ${periodId}`);
    this.name = "DateOutOfPeriodError";
  }
}

export class HistoryNotFoundError extends Error {
  // fallow-ignore-next-line unused-class-member -- Read dynamically by effect/result.ts for the stable API error contract.
  readonly code = "HISTORY_NOT_FOUND";

  constructor(historyId: string) {
    super(`History not found: ${historyId}`);
    this.name = "HistoryNotFoundError";
  }
}

export class DayEntryReceiptConflictError extends Error {
  // fallow-ignore-next-line unused-class-member -- The API error boundary reads codes dynamically.
  readonly code = "DAY_ENTRY_KEY_CONFLICT";
}
