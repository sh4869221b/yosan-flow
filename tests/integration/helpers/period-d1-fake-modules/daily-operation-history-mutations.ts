import { replayDailyHistoryRows } from "./daily-history-replay";
import { requirePeriodYenFits } from "#lib/server/domain/yen.ts";
import { toDailyTotalKey, type PeriodAwareD1FakeState } from "./table-state";
import { dailyWriteIsEligible } from "./daily-write-eligibility";
import type { DailyOperationHistoryRow } from "./types";

type HistoryIdentity = {
  readonly periodId: string;
  readonly date: string;
  readonly id: string;
};

export function applyDailyOperationHistoryMutation(
  sql: string,
  args: unknown[],
  state: PeriodAwareD1FakeState,
): number {
  const normalizedSql = sql
    .toLowerCase()
    .replaceAll('"', "")
    .trim()
    .replace(/\s+/g, " ");
  if (tryApplyRecursiveReplay(normalizedSql, args, state)) return 0;
  if (
    normalizedSql.startsWith("insert into daily_operation_histories_v2 (") &&
    normalizedSql.includes("from budget_periods left join daily_totals on ") &&
    args.length >= 24
  ) {
    if (
      !dailyWriteIsEligible(state, args[1], args[2], normalizedSql, args.at(-1))
    )
      return 0;
    applyInsert(args, state);
    return 1;
  }
  return applyHistoryRowChange(normalizedSql, args, state);
}

function tryApplyRecursiveReplay(
  normalizedSql: string,
  args: unknown[],
  state: PeriodAwareD1FakeState,
): boolean {
  if (
    !normalizedSql.startsWith("with recursive") ||
    !normalizedSql.includes(
      "update daily_operation_histories_v2 set before_total_yen = replay_writes.before_total_yen",
    ) ||
    !normalizedSql.includes("from replay_writes")
  ) {
    return false;
  }

  const [periodId, date, id] = args.slice(0, 3).map(String);
  const target = state.dailyOperationHistories.find((row) =>
    matchesHistory(row, { periodId, date, id }),
  );
  const amount = args[3] === null ? null : Number(args[3]);
  if (!target) return true;
  const afterTotalYen =
    amount === target.input_yen
      ? (state.dailyTotals.get(toDailyTotalKey(date, periodId))
          ?.total_used_yen ?? 0)
      : replayDailyHistoryRows(
          periodId,
          date,
          state.dailyOperationHistories,
          id,
          amount,
          args[6] === 1,
        );
  requireFakePeriodYenFits(state, periodId, date, afterTotalYen);

  return true;
}

function applyHistoryRowChange(
  sql: string,
  args: unknown[],
  state: PeriodAwareD1FakeState,
): number {
  const where =
    "where ((daily_operation_histories_v2.budget_period_id = ? and daily_operation_histories_v2.date = ?) and daily_operation_histories_v2.id = ?)";
  const update =
    sql ===
      `update daily_operation_histories_v2 set input_yen = ?, memo = ? ${where}` &&
    args.length === 5;
  const remove =
    sql === `delete from daily_operation_histories_v2 ${where}` &&
    args.length === 3;
  if (!update && !remove)
    throw new Error(`Unhandled daily history mutation in D1 fake: ${sql}`);

  const [periodId, date, id] = args.slice(-3).map(String);
  const rows = state.dailyOperationHistories;
  const index = rows.findIndex((row) =>
    matchesHistory(row, { periodId, date, id }),
  );
  if (index < 0) return 0;
  if (remove) {
    rows.splice(index, 1);
  } else {
    rows[index].input_yen = Number(args[0]);
    rows[index].memo = args[1] === null ? null : String(args[1]);
  }
  return 1;
}

function applyInsert(args: unknown[], state: PeriodAwareD1FakeState): void {
  const id = String(args[0]);
  const duplicated = state.dailyOperationHistories.some((row) => row.id === id);
  if (duplicated) {
    throw new Error(
      "D1_ERROR: UNIQUE constraint failed: daily_operation_histories_v2.id",
    );
  }

  const budgetPeriodId = String(args[1]);
  const date = String(args[2]);
  const operationType = args[3] === "overwrite" ? "overwrite" : "add";
  const inputYen = Number(args[4]);
  const total = state.dailyTotals.get(toDailyTotalKey(date, budgetPeriodId));
  const beforeTotalYen = total?.total_used_yen ?? 0;
  const afterTotalYen =
    operationType === "add" ? beforeTotalYen + inputYen : inputYen;
  requireFakePeriodYenFits(state, budgetPeriodId, date, afterTotalYen);

  const rowid = state.nextHistoryRowId();
  const writeOrder =
    Math.max(
      0,
      ...state.dailyOperationHistories
        .filter(
          (row) => row.budget_period_id === budgetPeriodId && row.date === date,
        )
        .map((row) => row.write_order),
    ) + 1;
  state.dailyOperationHistories.push({
    write_order: writeOrder,
    rowid,
    id,
    budget_period_id: budgetPeriodId,
    date,
    operation_type: operationType,
    input_yen: inputYen,
    before_total_yen: beforeTotalYen,
    after_total_yen: afterTotalYen,
    memo: args[18] === null ? null : String(args[18]),
    created_at: String(args[19]),
  });
}

function requireFakePeriodYenFits(
  state: PeriodAwareD1FakeState,
  periodId: string,
  date: string,
  afterTotalYen: number,
) {
  requirePeriodYenFits(
    state.dailyTotals.values().map((row) => ({
      budgetPeriodId: row.budget_period_id,
      date: row.date,
      totalUsedYen: row.total_used_yen,
    })),
    periodId,
    date,
    afterTotalYen,
  );
}

function matchesHistory(
  row: DailyOperationHistoryRow,
  identity: HistoryIdentity,
): boolean {
  return (
    row.budget_period_id === identity.periodId &&
    row.date === identity.date &&
    row.id === identity.id
  );
}
