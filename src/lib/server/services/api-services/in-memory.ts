import { Effect, Semaphore } from "effect";
import { createInMemoryDatabaseClient } from "#lib/server/db/client.ts";
import {
  createInMemoryBudgetPeriodRepository,
  PeriodValidationError,
  type BudgetPeriodRecord,
} from "#lib/server/db/budget-period-repository.ts";
import {
  createDailyHistoryRepository,
  type DailyHistoryRecord,
} from "#lib/server/db/daily-history-repository.ts";
import {
  createDailyTotalRepository,
  type DailyTotalRecord,
} from "#lib/server/db/daily-total-repository.ts";
import { isDateWithinPeriod } from "#lib/server/domain/budget-period.ts";
import {
  DayEntryService,
  PeriodNotFoundError,
} from "#lib/server/services/day-entry-service.ts";
import { createPeriodUpdateService } from "#lib/server/services/period-update/period-update-service.ts";
import { formatJstDate } from "#lib/server/time/jst-format.ts";
import { DayEntryReceiptConflictError } from "#lib/server/services/day-entry/errors.ts";
import {
  dayEntryFingerprint,
  type DayEntryCommand,
} from "#lib/server/services/day-entry/receipt.ts";
import { toEffectError } from "#lib/server/effect/runtime.ts";
import type {
  CreateInMemoryApiServicesInput,
  InMemoryApiServicesWithInternals,
} from "./types";

export function createInMemoryApiServices(
  input: CreateInMemoryApiServicesInput = {},
): InMemoryApiServicesWithInternals {
  const now = input.now ?? (() => new Date());
  const databaseClient = createInMemoryDatabaseClient<
    BudgetPeriodRecord,
    DailyTotalRecord,
    DailyHistoryRecord
  >();
  const dailyTotalRepository = createDailyTotalRepository();
  const dailyHistoryRepository = createDailyHistoryRepository();

  const mutationSemaphore = Semaphore.makeUnsafe(1);
  function runSerializedEffect<T>(
    work: () => Effect.Effect<T, Error>,
  ): Effect.Effect<T, Error> {
    return mutationSemaphore.withPermit(Effect.suspend(work));
  }

  const budgetPeriodRepository = createInMemoryBudgetPeriodRepository([], {
    listOwnedEntryDates: () => {
      const state = databaseClient.dumpState();
      const totalDates = Object.create(null) as Record<string, string[]>;
      const historyDates = Object.create(null) as Record<string, string[]>;
      for (const total of state.dailyTotals.values()) {
        (totalDates[total.budgetPeriodId] ??= []).push(total.date);
      }
      for (const history of state.dailyOperationHistories) {
        (historyDates[history.budgetPeriodId] ??= []).push(history.date);
      }
      return { totalDates, historyDates };
    },
    runSerializedEffect,
  });

  const rawDayEntryService = new DayEntryService({
    databaseClient,
    budgetPeriodRepository,
    dailyTotalRepository,
    dailyHistoryRepository,
    now: () => now().toISOString(),
    createHistoryId: input.createHistoryId,
  });

  const epoch = crypto.randomUUID().replaceAll("-", "");
  const receipts = new Map<string, string>();
  function writeDay(
    command: DayEntryCommand,
    mode: "add" | "overwrite",
  ): Effect.Effect<unknown, Error> {
    const write = () =>
      mode === "add"
        ? rawDayEntryService.addDailyAmount(command)
        : rawDayEntryService.overwriteDailyAmount(command);
    const key = command.idempotencyKey;
    if (key === undefined) return runSerializedEffect(write);
    return runSerializedEffect(() =>
      Effect.gen(function* () {
        const fingerprint = yield* Effect.tryPromise({
          try: () => dayEntryFingerprint(command, mode),
          catch: toEffectError,
        });
        const previous = receipts.get(key);
        if (previous === fingerprint) return;
        if (previous !== undefined)
          return yield* Effect.fail(new DayEntryReceiptConflictError());
        yield* write();
        receipts.set(key, fingerprint);
      }).pipe(Effect.uninterruptible),
    );
  }

  function assertNoOutOfRangePeriodEntries(
    periodId: string,
    startDate: string,
    endDate: string,
  ): Effect.Effect<void, Error> {
    return Effect.gen(function* () {
      const hasOutOfRangeEntries = yield* databaseClient.read((tx) =>
        Effect.succeed(
          [...tx.state.dailyTotals.values()].some(
            (row) =>
              row.budgetPeriodId === periodId &&
              !isDateWithinPeriod(row.date, startDate, endDate),
          ) ||
            tx.state.dailyOperationHistories.some(
              (row) =>
                row.budgetPeriodId === periodId &&
                !isDateWithinPeriod(row.date, startDate, endDate),
            ),
        ),
      );

      if (hasOutOfRangeEntries) {
        return yield* Effect.fail(
          new PeriodValidationError(
            "PERIOD_HAS_OUT_OF_RANGE_ENTRIES",
            `period ${periodId} has entries outside the updated range`,
          ),
        );
      }
    });
  }

  const updateOrdinary = (periodInput: {
    readonly id: string;
    readonly startDate: string;
    readonly endDate: string;
    readonly budgetYen?: number;
  }) =>
    runSerializedEffect(() =>
      Effect.gen(function* () {
        yield* assertNoOutOfRangePeriodEntries(
          periodInput.id,
          periodInput.startDate,
          periodInput.endDate,
        );

        return yield* budgetPeriodRepository.updatePeriod({
          ...periodInput,
          nowIso: now().toISOString(),
        });
      }),
    );
  const updatePeriod = createPeriodUpdateService({
    budgetPeriodRepository,
    updateOrdinary,
    assertNoOutOfRangeEntries: assertNoOutOfRangePeriodEntries,
    nowIso: () => now().toISOString(),
  });

  return {
    databaseClient,
    budgetPeriodRepository,
    dailyTotalRepository,
    dailyHistoryRepository,
    dayEntryService: {
      addDailyAmount: (command) => writeDay(command, "add"),
      overwriteDailyAmount: (command) => writeDay(command, "overwrite"),
      updateHistoryEntry: (command) =>
        runSerializedEffect(() =>
          rawDayEntryService.updateHistoryEntry(command),
        ),
      deleteHistoryEntry: (command) =>
        runSerializedEffect(() =>
          rawDayEntryService.deleteHistoryEntry(command),
        ),
    },
    createPeriod: (periodInput) =>
      runSerializedEffect(() =>
        budgetPeriodRepository.createPeriod({
          ...periodInput,
          nowIso: now().toISOString(),
        }),
      ),
    updatePeriod,
    getDayEntryEpoch: () => Effect.succeed(epoch),
    listPeriods: () => budgetPeriodRepository.listPeriods(),
    listDailyTotalsByPeriodId: (periodId) =>
      databaseClient.read((tx) =>
        Effect.succeed(
          [...tx.state.dailyTotals.values()]
            .filter((row) => row.budgetPeriodId === periodId)
            .map((row) => ({
              date: row.date,
              budgetPeriodId: row.budgetPeriodId,
              totalUsedYen: row.totalUsedYen,
            }))
            .sort((left, right) => left.date.localeCompare(right.date)),
        ),
      ),
    listHistoryByDate: (periodId, date) =>
      Effect.gen(function* () {
        const period = yield* budgetPeriodRepository.findById(periodId);
        if (!period) {
          return yield* Effect.fail(new PeriodNotFoundError(periodId));
        }
        return yield* databaseClient.read((tx) =>
          dailyHistoryRepository.listHistoriesByDate(tx, date, periodId),
        );
      }),
    nowIso: () => now().toISOString(),
    jstToday: () => formatJstDate(now()),
  };
}
