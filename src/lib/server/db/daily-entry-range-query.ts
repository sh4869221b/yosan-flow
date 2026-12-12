import { and, eq, gt, lt, or, type SQLWrapper } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import type { createDrizzleD1Database } from "#lib/server/db/client.ts";
import {
  daily_operation_histories_v2,
  daily_totals,
} from "#lib/server/db/schema.ts";

export function dailyEntryOutsideRange(
  table: { budget_period_id: SQLiteColumn; date: SQLiteColumn },
  periodId: string | SQLWrapper,
  startDate: string | SQLWrapper,
  endDate: string | SQLWrapper,
) {
  const inPeriod = eq(table.budget_period_id, periodId);
  // Each OR branch can seek directly into the (budget_period_id, date) index.
  return or(
    and(inPeriod, lt(table.date, startDate)),
    and(inPeriod, gt(table.date, endDate)),
  );
}

export async function hasD1EntriesOutsidePeriod(
  database: ReturnType<typeof createDrizzleD1Database>,
  periodId: string,
  startDate: string,
  endDate: string,
): Promise<boolean> {
  const [totals, histories] = await database.batch([
    database
      .select({ date: daily_totals.date })
      .from(daily_totals)
      .where(dailyEntryOutsideRange(daily_totals, periodId, startDate, endDate))
      .limit(1),
    database
      .select({ id: daily_operation_histories_v2.id })
      .from(daily_operation_histories_v2)
      .where(
        dailyEntryOutsideRange(
          daily_operation_histories_v2,
          periodId,
          startDate,
          endDate,
        ),
      )
      .limit(1),
  ]);
  return totals.length > 0 || histories.length > 0;
}
