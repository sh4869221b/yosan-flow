import { describe, expect, it } from "vitest";
import { runApiEffect } from "#lib/server/effect/runtime.ts";
import { createD1DailyHistoryRepository } from "#lib/server/db/daily-history-d1-repository.ts";
import { createD1DailyTotalRepository } from "#lib/server/db/daily-total-repository.ts";
import { createDrizzleD1Database } from "#lib/server/db/client.ts";
import { buildDailyEntryStatements } from "#lib/server/db/day-entry-write-sql.ts";
import { createPeriodAwareD1Fake } from "./period-d1-fake";
import { applyDailyOperationHistoryMutation } from "./period-d1-fake-modules/daily-operation-history-mutations";
import { applySqlMutation } from "./period-d1-fake-modules/sql-dispatch";
import {
  createPeriodAwareD1FakeState,
  toDailyTotalKey,
} from "./period-d1-fake-modules/table-state";
import type {
  DailyOperationHistoryRow,
  DailyTotalRow,
} from "./period-d1-fake-modules/types";

const PERIOD_ID = "period-a";
const DATE = "2026-04-20";
const UPDATE_SQL =
  "UPDATE daily_operation_histories_v2 SET input_yen = ?, memo = ? WHERE ((daily_operation_histories_v2.budget_period_id = ? AND daily_operation_histories_v2.date = ?) AND daily_operation_histories_v2.id = ?)";
const REPLAY_SQL =
  "WITH RECURSIVE replay_writes AS (SELECT 1) UPDATE daily_operation_histories_v2 SET before_total_yen = replay_writes.before_total_yen FROM replay_writes";

function historyRow(
  overrides: Partial<DailyOperationHistoryRow>,
): DailyOperationHistoryRow {
  return {
    rowid: overrides.rowid ?? 1,
    write_order: overrides.write_order ?? 1,
    id: overrides.id ?? "history-a",
    budget_period_id: overrides.budget_period_id ?? PERIOD_ID,
    date: overrides.date ?? DATE,
    operation_type: overrides.operation_type ?? "add",
    input_yen: overrides.input_yen ?? 100,
    before_total_yen: overrides.before_total_yen ?? 0,
    after_total_yen: overrides.after_total_yen ?? 100,
    memo: overrides.memo ?? null,
    created_at: overrides.created_at ?? "2026-04-20T00:00:00.000Z",
  };
}

function dailyTotalRow(overrides: Partial<DailyTotalRow>): DailyTotalRow {
  return {
    budget_period_id: overrides.budget_period_id ?? PERIOD_ID,
    date: overrides.date ?? DATE,
    year_month: overrides.year_month ?? "2026-04",
    total_used_yen: overrides.total_used_yen ?? 0,
    updated_at: overrides.updated_at ?? "2026-04-20T00:00:00.000Z",
  };
}

describe("applyDailyOperationHistoryMutation", () => {
  it("replays rows only within the selected period and date", () => {
    const state = createPeriodAwareD1FakeState();
    state.dailyOperationHistories.push(
      historyRow({
        rowid: 2,
        id: "later-add",
        input_yen: 50,
        before_total_yen: -1,
        after_total_yen: -1,
        created_at: "2026-04-20T00:02:00.000Z",
      }),
      historyRow({
        rowid: 1,
        id: "first-add",
        input_yen: 99,
        before_total_yen: -1,
        after_total_yen: -1,
        created_at: "2026-04-20T00:01:00.000Z",
      }),
      historyRow({
        rowid: 3,
        id: "overwrite",
        operation_type: "overwrite",
        input_yen: 20,
        before_total_yen: -1,
        after_total_yen: -1,
        created_at: "2026-04-20T00:03:00.000Z",
      }),
      historyRow({
        id: "other-date",
        date: "2026-04-21",
        before_total_yen: 7,
        after_total_yen: 11,
      }),
      historyRow({
        id: "other-period",
        budget_period_id: "other-period",
        date: DATE,
        before_total_yen: 30,
        after_total_yen: 40,
      }),
    );

    applyDailyOperationHistoryMutation(
      REPLAY_SQL,
      [PERIOD_ID, DATE, "first-add", 100, PERIOD_ID, DATE, 0, 100, 100, 100],
      state,
    );

    expect(state.dailyOperationHistories).toMatchObject([
      { id: "later-add", before_total_yen: 100, after_total_yen: 150 },
      { id: "first-add", before_total_yen: 0, after_total_yen: 100 },
      { id: "overwrite", before_total_yen: 150, after_total_yen: 20 },
      { id: "other-date", before_total_yen: 7, after_total_yen: 11 },
      { id: "other-period", before_total_yen: 30, after_total_yen: 40 },
    ]);
  });

  it("inserts computed rows and rolls back a batch on duplicate IDs", async () => {
    const now = "2026-04-20T00:11:00.000Z";
    const db = createPeriodAwareD1Fake([], {
      periods: [
        {
          id: PERIOD_ID,
          start_date: "2026-04-01",
          end_date: "2026-04-30",
          budget_yen: 1000,
          status: "active",
          predecessor_period_id: null,
          created_at: now,
          updated_at: now,
        },
      ],
      totalDates: { [PERIOD_ID]: [DATE] },
    });
    const database = createDrizzleD1Database(db);
    const statements = (id: string) =>
      buildDailyEntryStatements(database, {
        mode: "add",
        total: {
          budgetPeriodId: PERIOD_ID,
          date: DATE,
          yearMonth: "2026-04",
          totalUsedYen: 250,
          nowIso: now,
        },
        history: {
          id,
          budgetPeriodId: PERIOD_ID,
          date: DATE,
          operationType: "add",
          inputYen: 250,
          memo: "add memo",
          createdAt: now,
        },
      });
    await db.batch(statements("computed-add"));
    await expect(
      db.batch([...statements("rolled-back"), ...statements("computed-add")]),
    ).rejects.toThrow(
      "D1_ERROR: UNIQUE constraint failed: daily_operation_histories_v2.id",
    );
    const history = await runApiEffect(
      createD1DailyHistoryRepository({ db }).listHistoriesByDate(
        DATE,
        PERIOD_ID,
      ),
    );
    expect(history).toMatchObject([
      {
        id: "computed-add",
        beforeTotalYen: 1,
        afterTotalYen: 251,
        memo: "add memo",
      },
    ]);
    await expect(
      runApiEffect(
        createD1DailyTotalRepository({ db }).listByPeriodId(PERIOD_ID),
      ),
    ).resolves.toMatchObject([{ totalUsedYen: 251 }]);
  });

  it("updates daily totals after history mutation through SQL dispatch", () => {
    const state = createPeriodAwareD1FakeState();
    state.dailyOperationHistories.push(
      historyRow({
        rowid: 1,
        id: "history-a",
        created_at: "2026-04-20T00:01:00.000Z",
      }),
      historyRow({
        rowid: 2,
        id: "history-b",
        input_yen: 25,
        before_total_yen: 100,
        after_total_yen: 125,
        created_at: "2026-04-20T00:02:00.000Z",
      }),
    );

    applySqlMutation(
      REPLAY_SQL,
      [PERIOD_ID, DATE, "history-a", 200, PERIOD_ID, DATE, 0, 200, 200, 200],
      state,
    );
    applySqlMutation(
      "INSERT INTO daily_totals SELECT after_total_yen FROM daily_operation_histories_v2 WHERE budget_period_id = ? AND date = ? ORDER BY write_order DESC, rowid DESC LIMIT ? ON CONFLICT (budget_period_id, date) DO UPDATE SET total_used_yen = excluded.total_used_yen",
      [
        PERIOD_ID,
        DATE,
        "2026-04",
        "2026-04-20T00:12:00.000Z",
        PERIOD_ID,
        DATE,
        PERIOD_ID,
        DATE,
        "history-a",
        200,
        1,
      ],
      state,
    );
    applySqlMutation(
      UPDATE_SQL,
      [200, "edited", PERIOD_ID, DATE, "history-a"],
      state,
    );

    expect(state.dailyOperationHistories).toMatchObject([
      {
        id: "history-a",
        input_yen: 200,
        before_total_yen: 0,
        after_total_yen: 200,
        memo: "edited",
      },
      { id: "history-b", before_total_yen: 200, after_total_yen: 225 },
    ]);
    expect(state.dailyTotals.get(toDailyTotalKey(DATE, PERIOD_ID))).toEqual(
      dailyTotalRow({
        total_used_yen: 225,
        updated_at: "2026-04-20T00:12:00.000Z",
      }),
    );
  });
});
