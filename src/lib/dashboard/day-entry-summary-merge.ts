import type {
  DailyRow,
  PeriodSummary,
} from "#lib/dashboard/controller-types.ts";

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
