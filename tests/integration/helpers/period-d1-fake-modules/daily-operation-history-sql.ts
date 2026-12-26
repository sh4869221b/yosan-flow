import { filterEntriesOutsideRange } from "./entries-outside-range";
import type { PeriodAwareD1FakeState } from "./table-state";
import type { DailyOperationHistoryRow } from "./types";

export function queryDailyOperationHistories(
  sql: string,
  args: unknown[],
  state: PeriodAwareD1FakeState,
): DailyOperationHistoryRow[] {
  const suffix = sql
    .toLowerCase()
    .replace(/^select .+? from "daily_operation_histories_v2"/, "");
  const rows = [...state.dailyOperationHistories];
  const inPeriod = '"daily_operation_histories_v2"."budget_period_id" = ?';
  const date = '"daily_operation_histories_v2"."date"';
  if (
    suffix ===
    ` where ((${inPeriod} and ${date} < ?) or (${inPeriod} and ${date} > ?)) limit ?`
  ) {
    return filterEntriesOutsideRange(rows, args);
  }
  if (
    suffix ===
    ` where (${inPeriod} and ${date} = ?) order by "daily_operation_histories_v2"."write_order" desc, rowid desc`
  ) {
    const periodId = String(args[0]);
    const day = String(args[1]);
    return rows
      .filter((row) => row.budget_period_id === periodId && row.date === day)
      .sort(
        (left, right) =>
          right.write_order - left.write_order || right.rowid - left.rowid,
      );
  }
  throw new Error(
    `Unhandled daily_operation_histories_v2 query in D1 fake: ${sql}`,
  );
}
