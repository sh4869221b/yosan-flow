const projections = {
  budget_periods: [
    "id",
    "end_date",
    "id, start_date",
    "id, start_date, end_date, budget_yen, status, predecessor_period_id, created_at, updated_at",
  ],
  daily_totals: [
    "date",
    "date, budget_period_id, total_used_yen",
    "budget_period_id, date, year_month, total_used_yen, updated_at",
  ],
  daily_operation_histories_v2: [
    "id",
    "id, budget_period_id, date, operation_type, input_yen, before_total_yen, after_total_yen, memo, created_at, write_order",
  ],
};

export function rowProjector(table: keyof typeof projections, sql: string) {
  const selection = (/^select (.+?) from /i.exec(sql) ??
    / returning (.+)$/i.exec(sql))?.[1];
  const projection = selection?.replaceAll('"', "");
  if (projection === undefined || !projections[table].includes(projection)) {
    throw new Error(`Unhandled projection in D1 fake: ${sql}`);
  }
  const columns = projection.split(", ");
  return (row: Record<string, unknown>) => columns.map((column) => row[column]);
}
