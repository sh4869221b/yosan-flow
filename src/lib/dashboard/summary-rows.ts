import type {
  DailyRow,
  PeriodSummary,
} from "#lib/dashboard/controller-types.ts";

// Summaries emit daily rows in ascending ISO date order.
export function firstRowIndexOnOrAfter(
  rows: readonly DailyRow[],
  date: string,
): number {
  let start = 0;
  let end = rows.length;
  while (start < end) {
    const middle = start + Math.floor((end - start) / 2);
    if (rows[middle].date < date) start = middle + 1;
    else end = middle;
  }
  return start;
}

export function findSummaryRow(
  summary: PeriodSummary,
  date: string | null,
): DailyRow | null {
  if (date == null) return null;
  const row =
    summary.dailyRows[firstRowIndexOnOrAfter(summary.dailyRows, date)];
  return row?.date === date ? row : null;
}

// Same-period responses normally align by index. Track only recordings
// that still need a date lookup, including rows shifted by a range change.
function missingRecordings(
  base: readonly DailyRow[],
  other: readonly DailyRow[],
): Set<string> | undefined {
  let dates: Set<string> | undefined;
  for (let index = 0; index < other.length; index++) {
    const row = other[index];
    if (!row.isRecorded) continue;
    const match = base[index];
    if (match?.isRecorded && match.date === row.date) continue;
    dates ??= new Set<string>();
    dates.add(row.date);
  }
  return dates;
}

// Add operations only increase totals and can only add recorded dates. Merge
// those facts across concurrent success snapshots until reconciliation runs.
export function mergeAddedSummary(
  candidate: PeriodSummary,
  current: PeriodSummary | null,
): PeriodSummary {
  if (current == null || current.periodId !== candidate.periodId)
    return candidate;
  const base =
    candidate.plannedTotalYen > current.plannedTotalYen ? candidate : current;
  const other = base === candidate ? current : candidate;
  const recordedDates = missingRecordings(base.dailyRows, other.dailyRows);
  if (!recordedDates) return base;
  let dailyRows: DailyRow[] | undefined;
  for (let index = 0; index < base.dailyRows.length; index++) {
    const row = base.dailyRows[index];
    if (row.isRecorded || !recordedDates.has(row.date)) continue;
    dailyRows ??= base.dailyRows.slice();
    dailyRows[index] = { ...row, isRecorded: true };
  }
  return dailyRows ? { ...base, dailyRows } : base;
}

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
