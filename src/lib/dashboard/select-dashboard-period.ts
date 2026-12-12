import type { BudgetPeriodRecord } from "#lib/server/db/budget-period-types.ts";

export function selectDashboardPeriod(
  periods: readonly BudgetPeriodRecord[],
  preferredId: string | null,
  today: string,
): BudgetPeriodRecord | null {
  if (preferredId !== null) {
    const preferred = periods.find((period) => period.id === preferredId);
    if (preferred) return preferred;
  }

  const current = periods.find(
    (period) =>
      period.status === "active" &&
      period.startDate <= today &&
      today <= period.endDate,
  );
  if (current?.id != null) return current;
  const latest = periods.at(-1);
  return latest?.id != null ? latest : null;
}
