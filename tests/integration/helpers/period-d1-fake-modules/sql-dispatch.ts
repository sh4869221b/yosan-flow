import {
  applyBudgetPeriodMutation,
  queryBudgetPeriods,
} from "./budget-period-sql";
import { applyDailyOperationHistoryMutation } from "./daily-operation-history-mutations";
import { queryDailyOperationHistories } from "./daily-operation-history-sql";
import { applyDailyTotalMutation, queryDailyTotals } from "./daily-total-sql";
import { rowProjector } from "./raw-row-mapping";
import { dailyWriteIsEligible } from "./daily-write-eligibility";
import type { PeriodAwareD1FakeState } from "./table-state";

export function selectRawRows(
  sql: string,
  args: unknown[],
  state: PeriodAwareD1FakeState,
): unknown[][] {
  const normalized = sql.toLowerCase();
  if (normalized === 'select "epoch" from "day_entry_cutover" limit ?') {
    return [["d".repeat(32)]];
  }
  if (
    normalized ===
    'select "fingerprint" from "day_entry_receipts_v2" where "day_entry_receipts_v2"."key" = ?'
  ) {
    const fingerprint = state.receipts.get(String(args[0]));
    return fingerprint === undefined ? [] : [[fingerprint]];
  }
  const table = /^select .+? from "(\w+)"/.exec(normalized)?.[1];
  switch (table) {
    case "budget_periods":
      return queryBudgetPeriods(sql, args, state).map(rowProjector(table, sql));
    case "daily_totals":
      return queryDailyTotals(sql, args, state).map(rowProjector(table, sql));
    case "daily_operation_histories_v2":
      return queryDailyOperationHistories(sql, args, state).map(
        rowProjector(table, sql),
      );
  }
  throw new Error(`Unhandled query in D1 fake: ${sql}`);
}

export function applySqlMutation(
  sql: string,
  args: unknown[],
  state: PeriodAwareD1FakeState,
  linkedBoundaryChangesOverride?: number,
): number {
  const normalized = sql.toLowerCase().replaceAll('"', "").trim();
  const target = /^(?:insert into|update|delete from|with) (\w+)\b/.exec(
    normalized,
  )?.[1];
  switch (target) {
    case "day_entry_receipts_v2":
      return applyReceiptMutation(normalized, args, state);
    case "daily_operation_histories_v2":
    case "recursive":
      return applyDailyOperationHistoryMutation(sql, args, state);
    case "daily_totals":
      return applyDailyTotalMutation(sql, args, state);
    case "budget_periods":
    case "linked_boundary_input":
      return applyBudgetPeriodMutation(
        sql,
        args,
        state,
        linkedBoundaryChangesOverride,
      ).length;
  }
  throw new Error(`Unhandled mutation in D1 fake: ${sql}`);
}

function applyReceiptMutation(
  sql: string,
  args: unknown[],
  state: PeriodAwareD1FakeState,
): number {
  if (sql === "delete from day_entry_receipts_v2") {
    const size = state.receipts.size;
    state.receipts.clear();
    return size;
  }
  if (
    !sql.startsWith(
      "insert into day_entry_receipts_v2 (key, fingerprint) select ? as key, ? as fingerprint from budget_periods where ((",
    ) ||
    args.length !== 6
  ) {
    throw new Error(`Unhandled receipt mutation in D1 fake: ${sql}`);
  }
  const [key, fingerprint, id, date] = args.map(String);
  if (!dailyWriteIsEligible(state, id, date, sql, args.at(-1))) return 0;
  state.receipts.set(key, fingerprint);
  return 1;
}
