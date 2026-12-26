import { assertValidDate } from "#lib/server/domain/daily-entry.ts";
import { requireSafeYen } from "#lib/server/domain/yen.ts";
import type { DailyHistoryRecord } from "#lib/server/db/daily-history-types.ts";
import type { DailyOperationHistoryRow } from "#lib/server/db/schema.ts";

export function toDailyHistoryRecord(
  row: DailyOperationHistoryRow,
): DailyHistoryRecord {
  assertValidDate(row.date);
  return {
    id: row.id,
    date: row.date,
    budgetPeriodId: row.budget_period_id,
    operationType: row.operation_type,
    inputYen: requireSafeYen(row.input_yen),
    beforeTotalYen: requireSafeYen(row.before_total_yen),
    afterTotalYen: requireSafeYen(row.after_total_yen),
    memo: row.memo,
    createdAt: row.created_at,
  };
}
