import { filterEntriesOutsideRange } from "./entries-outside-range";
import { toDailyTotalKey, type PeriodAwareD1FakeState } from "./table-state";
import { dailyWriteIsEligible } from "./daily-write-eligibility";
import type { DailyTotalRow } from "./types";

export function queryDailyTotals(
  sql: string,
  args: unknown[],
  state: PeriodAwareD1FakeState,
): DailyTotalRow[] {
  const suffix = sql
    .toLowerCase()
    .replace(/^select .+? from "daily_totals"/, "");
  const rows = [...state.dailyTotals.values()];
  const inPeriod = '"daily_totals"."budget_period_id" = ?';
  const date = '"daily_totals"."date"';
  if (
    suffix ===
    ` where ((${inPeriod} and ${date} < ?) or (${inPeriod} and ${date} > ?)) limit ?`
  ) {
    return filterEntriesOutsideRange(rows, args);
  }
  if (suffix === ` where ${inPeriod} order by ${date} asc`) {
    const periodId = String(args[0]);
    return rows
      .filter((row) => row.budget_period_id === periodId)
      .sort((left, right) => left.date.localeCompare(right.date));
  }
  throw new Error(`Unhandled daily_totals query in D1 fake: ${sql}`);
}

export function applyDailyTotalMutation(
  sql: string,
  args: unknown[],
  state: PeriodAwareD1FakeState,
): number {
  const normalizedSql = sql.toLowerCase().replaceAll('"', "");

  if (
    normalizedSql.startsWith("delete from daily_totals where (") &&
    args.length >= 8 &&
    normalizedSql.includes("not exists")
  ) {
    deleteReplayedDailyTotal(args, state);
    return 0;
  }
  if (
    normalizedSql.startsWith("insert into daily_totals") &&
    normalizedSql.includes("from daily_operation_histories_v2") &&
    /order by (?:daily_operation_histories_v2\.)?write_order desc, rowid desc/.test(
      normalizedSql,
    )
  ) {
    upsertReplayedDailyTotal(args, state, normalizedSql.includes("is null"));
    return 0;
  }

  if (
    !normalizedSql.startsWith(
      "insert into daily_totals (budget_period_id, date, year_month, total_used_yen, updated_at) select ",
    ) ||
    !normalizedSql.includes("from budget_periods where ") ||
    !/on conflict \(daily_totals\.budget_period_id, daily_totals\.date\) do update set year_month = excluded\.year_month, total_used_yen = (?:daily_totals\.total_used_yen \+ )?excluded\.total_used_yen, updated_at = excluded\.updated_at$/.test(
      normalizedSql,
    ) ||
    args.length < 8
  ) {
    throw new Error(`Unhandled daily total mutation in D1 fake: ${sql}`);
  }
  const [periodId, date, yearMonth, input, now] = args;
  if (!dailyWriteIsEligible(state, periodId, date, normalizedSql, args.at(-1)))
    return 0;
  const key = toDailyTotalKey(String(date), String(periodId));
  const previous = state.dailyTotals.get(key);
  const isAdd = normalizedSql.includes(
    "daily_totals.total_used_yen + excluded.total_used_yen",
  );
  state.dailyTotals.set(key, {
    budget_period_id: String(periodId),
    date: String(date),
    year_month: String(yearMonth),
    total_used_yen:
      Number(input) + (isAdd ? (previous?.total_used_yen ?? 0) : 0),
    updated_at: String(now),
  });
  return 1;
}

function scopedHistories(
  state: PeriodAwareD1FakeState,
  periodId: unknown,
  date: unknown,
) {
  return state.dailyOperationHistories.filter(
    (row) => row.budget_period_id === periodId && row.date === date,
  );
}

function deleteReplayedDailyTotal(
  args: unknown[],
  state: PeriodAwareD1FakeState,
) {
  const [periodId, date, , , target] = args;
  const histories = scopedHistories(state, periodId, date);
  const excludedId = args[7];
  if (
    histories.some((row) => row.id === target) &&
    histories.every((row) => row.id === excludedId)
  ) {
    state.dailyTotals.delete(toDailyTotalKey(String(date), String(periodId)));
  }
}

function upsertReplayedDailyTotal(
  args: unknown[],
  state: PeriodAwareD1FakeState,
  deleting: boolean,
) {
  const [periodId, date, yearMonth, now] = args;
  const histories = scopedHistories(state, periodId, date);
  const targetId = deleting ? args[9] : args[8];
  const target = histories.find((row) => row.id === targetId);
  if (!target || (!deleting && target.input_yen === args[9])) return;
  const last = histories
    .filter((row) => !deleting || row.id !== targetId)
    .sort(
      (left, right) =>
        right.write_order - left.write_order || right.rowid - left.rowid,
    )[0];
  if (!last) return;
  state.dailyTotals.set(toDailyTotalKey(String(date), String(periodId)), {
    budget_period_id: String(periodId),
    date: String(date),
    year_month: String(yearMonth),
    total_used_yen: last.after_total_yen,
    updated_at: String(now),
  });
}
