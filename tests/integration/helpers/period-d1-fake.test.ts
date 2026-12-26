import { expect, it } from "vitest";
import { createPeriodAwareD1Fake } from "./period-d1-fake";

it("rejects unsupported statements and preserves supported empty query results", async () => {
  const db = createPeriodAwareD1Fake();
  const unknown = db.prepare("SELECT id FROM missing_table");
  await expect(unknown.raw()).rejects.toThrow("Unhandled");
  await expect(unknown.all()).rejects.toThrow("Unhandled");
  await expect(unknown.first()).rejects.toThrow("Unhandled");
  await expect(unknown.run()).rejects.toThrow("Unhandled");
  await expect(db.exec("DELETE FROM missing_table")).rejects.toThrow(
    "Unhandled",
  );
  await expect(
    db.prepare("UPDATE missing_table SET id = ?").bind("x").run(),
  ).rejects.toThrow("Unhandled");
  await expect(
    db
      .prepare(
        'select "id" from "budget_periods" where "budget_periods"."id" = ? and "budget_periods"."status" = ? limit ?',
      )
      .bind("missing", "active", 1)
      .raw(),
  ).rejects.toThrow("Unhandled");
  await expect(
    db
      .prepare(
        'update "budget_periods" set "budget_yen" = ?, "updated_at" = ? where "budget_periods"."status" = ?',
      )
      .bind(10, "now", "active")
      .run(),
  ).rejects.toThrow("Unhandled");
  const empty = db
    .prepare(
      'select "id" from "budget_periods" where "budget_periods"."id" = ? limit ?',
    )
    .bind("missing", 1);
  await expect(empty.raw()).resolves.toEqual([]);
  await expect(empty.run()).resolves.toMatchObject({
    success: true,
    results: [],
  });
});

it.each([
  [
    "insert into daily_totals (budget_period_id,date,year_month,total_used_yen,updated_at) select ?,?,?,?,? from budget_periods where id = ? and start_date <= ? and end_date >= ?",
    [
      "missing",
      "2026-04-20",
      "2026-04",
      5,
      "now",
      "missing",
      "2026-04-20",
      "2026-04-20",
    ],
  ],
  [
    "WITH RECURSIVE replay_writes AS (SELECT 1) UPDATE missing_table SET id = 1 FROM replay_writes",
    [],
  ],
  [
    "insert into day_entry_receipts_v2_old select ?, ? from budget_periods where id = ? and start_date <= ? and end_date >= ?",
    ["key", "fingerprint", "missing", "2026-04-20", "2026-04-20"],
  ],
  [
    "insert into day_entry_receipts_v2 (key, fingerprint) select ? as key, ? as fingerprint from budget_periods where ((budget_periods.id <> ? and budget_periods.start_date <= ? and budget_periods.end_date >= ?) and not exists (select fingerprint from day_entry_receipts_v2 where day_entry_receipts_v2.key = ?))",
    ["key", "fingerprint", "missing", "2026-04-20", "2026-04-20", "key"],
  ],
] as const)("rejects unsupported mutation %s", async (sql, args) => {
  const db = createPeriodAwareD1Fake();
  await expect(
    db
      .prepare(sql)
      .bind(...args)
      .run(),
  ).rejects.toThrow("Unhandled");
});
