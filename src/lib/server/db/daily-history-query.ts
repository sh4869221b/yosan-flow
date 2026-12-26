import { and, desc, eq, sql } from "drizzle-orm";
import { daily_operation_histories_v2 } from "#lib/server/db/schema.ts";

export function dailyHistoryScope(budgetPeriodId: string, date: string) {
  return and(
    eq(daily_operation_histories_v2.budget_period_id, budgetPeriodId),
    eq(daily_operation_histories_v2.date, date),
  );
}

export const dailyHistoryNewestFirst = [
  desc(daily_operation_histories_v2.write_order),
  desc(sql`rowid`),
];
