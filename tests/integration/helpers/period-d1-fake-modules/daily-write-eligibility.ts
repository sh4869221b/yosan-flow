import type { PeriodAwareD1FakeState } from "./table-state";

const period =
  "(budget_periods.id = ? and budget_periods.start_date <= ? and budget_periods.end_date >= ?)";
const receipt =
  "not exists (select fingerprint from day_entry_receipts_v2 where day_entry_receipts_v2.key = ?)";

export function dailyWriteIsEligible(
  state: PeriodAwareD1FakeState,
  id: unknown,
  value: unknown,
  sql: string,
  key: unknown,
): boolean {
  const where = sql.split(" on conflict ")[0];
  const withReceipt = where.endsWith(` where (${period} and ${receipt})`);
  if (!withReceipt && !where.endsWith(` where ${period}`)) {
    throw new Error(`Unhandled daily write condition in D1 fake: ${sql}`);
  }
  const record = state.periods.get(String(id));
  const date = String(value);
  return (
    record !== undefined &&
    record.start_date <= date &&
    date <= record.end_date &&
    (!withReceipt || !state.receipts.has(String(key)))
  );
}
