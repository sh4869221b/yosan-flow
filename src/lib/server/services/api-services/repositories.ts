import { Effect } from "effect";
import {
  createD1BudgetPeriodRepository,
  PeriodValidationError,
} from "#lib/server/db/budget-period-repository.ts";
import { createD1DailyHistoryRepository } from "#lib/server/db/daily-history-repository.ts";
import { createD1DailyTotalRepository } from "#lib/server/db/daily-total-repository.ts";
import { createD1DayEntryWriter } from "#lib/server/db/day-entry-writer.ts";
import { createDrizzleD1Database } from "#lib/server/db/client.ts";
import { hasD1EntriesOutsidePeriod } from "#lib/server/db/daily-entry-range-query.ts";
import { day_entry_cutover } from "#lib/server/db/schema.ts";
import { toEffectError } from "#lib/server/effect/runtime.ts";
import type { D1Database } from "#lib/server/db/d1-types.ts";

export function createD1ApiServiceRepositories(db: D1Database) {
  const budgetPeriodRepository = createD1BudgetPeriodRepository({
    db,
  });
  const dailyTotalRepository = createD1DailyTotalRepository({
    db,
  });
  const dailyHistoryRepository = createD1DailyHistoryRepository({
    db,
  });
  const database = createDrizzleD1Database(db);
  const dayEntryWriter = createD1DayEntryWriter({
    db,
  });

  return {
    budgetPeriodRepository,
    dailyTotalRepository,
    dailyHistoryRepository,
    dayEntryWriter,
    assertNoOutOfRangeEntries: (
      periodId: string,
      startDate: string,
      endDate: string,
    ) =>
      Effect.tryPromise({
        try: async () => {
          if (
            await hasD1EntriesOutsidePeriod(
              database,
              periodId,
              startDate,
              endDate,
            )
          ) {
            throw new PeriodValidationError(
              "PERIOD_HAS_OUT_OF_RANGE_ENTRIES",
              `period ${periodId} has entries outside the updated range`,
            );
          }
        },
        catch: toEffectError,
      }),
    getDayEntryEpoch: () =>
      Effect.tryPromise({
        try: async () => {
          const [row] = await database
            .select({ epoch: day_entry_cutover.epoch })
            .from(day_entry_cutover)
            .limit(1)
            .all();
          if (!row || !/^[0-9a-f]{32}$/.test(row.epoch))
            throw new Error("Day entry cutover has no valid epoch");
          return row.epoch;
        },
        catch: toEffectError,
      }),
  };
}
