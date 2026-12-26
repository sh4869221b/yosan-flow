import { Effect } from "effect";
import type {
  BudgetPeriodRecord,
  BudgetPeriodRepository,
} from "#lib/server/db/budget-period-repository.ts";
import { isDateWithinPeriod } from "#lib/server/domain/budget-period.ts";
import type { PeriodDayEntryCommand } from "#lib/server/services/day-entry-service.ts";
import { DateOutOfPeriodError, PeriodNotFoundError } from "./errors";

export type ExecuteEntryInput = {
  operationType: "add" | "overwrite";
  command: PeriodDayEntryCommand;
};

export type PreparedEntryInput = ExecuteEntryInput & {
  period: BudgetPeriodRecord;
  memo: string | null;
  nowIso: string;
};

type EntryPreparationInput = {
  execute: ExecuteEntryInput;
  budgetPeriodRepository: BudgetPeriodRepository;
  now: () => string;
};

export function validatePeriodDateEffect(
  budgetPeriodRepository: BudgetPeriodRepository,
  periodId: string,
  date: string,
): Effect.Effect<BudgetPeriodRecord, Error> {
  return Effect.gen(function* () {
    const period = yield* budgetPeriodRepository.findById(periodId);
    if (!period) {
      return yield* Effect.fail(new PeriodNotFoundError(periodId));
    }
    if (!isDateWithinPeriod(date, period.startDate, period.endDate)) {
      return yield* Effect.fail(new DateOutOfPeriodError(date, periodId));
    }
    return period;
  });
}

export function prepareEntryEffect(
  input: EntryPreparationInput,
): Effect.Effect<PreparedEntryInput, Error> {
  return Effect.gen(function* () {
    const memo = input.execute.command.memo ?? null;
    const nowIso = input.now();

    const period = yield* validatePeriodDateEffect(
      input.budgetPeriodRepository,
      input.execute.command.periodId,
      input.execute.command.date,
    );

    return {
      ...input.execute,
      period,
      memo,
      nowIso,
    };
  });
}
