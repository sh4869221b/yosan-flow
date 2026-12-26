import type { PeriodSummary } from "#lib/dashboard/controller-types.ts";

export function summaryConfigurationMatches(
  candidate: PeriodSummary,
  current: PeriodSummary | null,
): boolean {
  return (
    current == null ||
    current.periodId !== candidate.periodId ||
    (candidate.budgetYen === current.budgetYen &&
      candidate.startDate === current.startDate &&
      candidate.endDate === current.endDate)
  );
}

export function summarySpendingMatches(
  candidate: PeriodSummary,
  current: PeriodSummary | null,
): boolean {
  return (
    current == null ||
    current.periodId !== candidate.periodId ||
    (candidate.plannedTotalYen === current.plannedTotalYen &&
      candidate.dailyRows.length === current.dailyRows.length &&
      candidate.dailyRows.every(
        (row, index) =>
          row.date === current.dailyRows[index]?.date &&
          row.usedYen === current.dailyRows[index]?.usedYen &&
          row.isRecorded === current.dailyRows[index]?.isRecorded,
      ))
  );
}
