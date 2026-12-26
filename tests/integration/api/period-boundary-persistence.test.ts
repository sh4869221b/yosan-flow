import { describe, expect, it, vi } from "vitest";
import * as dailyEntry from "#lib/server/domain/daily-entry.ts";
import {
  createD1BudgetPeriodRepository,
  createInMemoryBudgetPeriodRepository,
  type BudgetPeriodRecord,
  type LinkedPeriodBoundaryUpdateCommand,
  type LinkedPeriodBoundaryUpdateResult,
} from "#lib/server/db/budget-period-repository.ts";
import { createPeriodAwareD1Fake } from "../helpers/period-d1-fake";
import { runApiEffect } from "#lib/server/effect/runtime.ts";
import {
  target,
  successor,
  laterBoundary as command,
  toD1Row,
  readPair,
} from "./period-boundary-sql-fixture";

type Seed = {
  readonly periods?: readonly BudgetPeriodRecord[];
  readonly totalDates?: Readonly<Record<string, readonly string[]>>;
  readonly historyDates?: Readonly<Record<string, readonly string[]>>;
  readonly linkedBoundaryChangesOverride?: number;
};

type Harness = {
  readonly update: (
    input: LinkedPeriodBoundaryUpdateCommand,
  ) => Promise<LinkedPeriodBoundaryUpdateResult>;
  readonly readPair: () => Promise<
    readonly [BudgetPeriodRecord, BudgetPeriodRecord]
  >;
};

type Implementation = "d1" | "in-memory";

function createHarness(
  implementation: Implementation,
  seed: Seed = {},
): Harness {
  const periods = [...(seed.periods ?? [target, successor])];
  const repository =
    implementation === "d1"
      ? createD1BudgetPeriodRepository({
          db: createPeriodAwareD1Fake([], {
            periods: periods.map(toD1Row),
            totalDates: seed.totalDates,
            historyDates: seed.historyDates,
            linkedBoundaryChangesOverride: seed.linkedBoundaryChangesOverride,
          }),
        })
      : createInMemoryBudgetPeriodRepository(periods, {
          listOwnedEntryDates: () => ({
            totalDates: seed.totalDates ?? {},
            historyDates: seed.historyDates ?? {},
          }),
          runSerializedEffect: (work) => work(),
        });
  return {
    update: (input) => runApiEffect(repository.updateLinkedBoundary(input)),
    readPair: () => readPair(repository),
  };
}

const implementations: readonly Implementation[] = ["d1", "in-memory"];

describe("linked period boundary persistence", () => {
  it("ignores inherited properties in the default entry date dictionaries", async () => {
    const before = { ...target, id: "constructor" };
    const next = { ...successor, predecessorPeriodId: before.id };
    const repository = createInMemoryBudgetPeriodRepository([before, next]);
    await expect(
      runApiEffect(
        repository.updateLinkedBoundary({
          ...command,
          target: { before, after: { ...command.target.after, id: before.id } },
          successor: { ...command.successor, before: next },
        }),
      ),
    ).resolves.toMatchObject({ changedCount: 2 });
  });

  it.each(implementations)(
    "atomically updates exactly two linked periods with %s",
    async (implementation) => {
      const harness = createHarness(implementation);

      const result = await harness.update(command);

      expect(result.changedCount).toBe(2);
      expect(result.target).toMatchObject({ endDate: "2026-07-21" });
      expect(result.successor).toMatchObject({
        startDate: "2026-07-22",
        endDate: successor.endDate,
        budgetYen: successor.budgetYen,
        status: successor.status,
      });
      await expect(harness.readPair()).resolves.toEqual([
        result.target,
        result.successor,
      ]);
    },
  );

  it.each(implementations)(
    "leaves both periods unchanged for every conditional miss with %s",
    async (implementation) => {
      const predecessor = {
        ...target,
        id: "predecessor",
        startDate: "2026-05-21",
        endDate: "2026-06-20",
      };
      const linkedTarget = { ...target, predecessorPeriodId: predecessor.id };
      const linkedCommand = {
        ...command,
        target: { ...command.target, before: linkedTarget },
      };
      const conflicts: readonly {
        readonly name: string;
        readonly seed?: Seed;
        readonly input?: LinkedPeriodBoundaryUpdateCommand;
      }[] = [
        {
          name: "stale full successor snapshot",
          input: {
            ...command,
            successor: {
              ...command.successor,
              before: { ...successor, budgetYen: successor.budgetYen + 1 },
            },
          },
        },
        {
          name: "multiple linked successors",
          seed: {
            periods: [target, successor, { ...successor, id: "successor-2" }],
          },
        },
        {
          name: "predecessor changed after preview",
          seed: {
            periods: [
              { ...predecessor, endDate: "2026-06-19" },
              linkedTarget,
              successor,
            ],
          },
          input: linkedCommand,
        },
        {
          name: "predecessor absent after preview",
          seed: { periods: [linkedTarget, successor] },
          input: linkedCommand,
        },
        {
          name: "proposed ranges are not continuous",
          input: {
            ...command,
            successor: {
              ...command.successor,
              after: { ...successor, startDate: "2026-07-23" },
            },
          },
        },
        {
          name: "proposed range also breaks continuity",
          input: {
            ...command,
            successor: {
              ...command.successor,
              after: { ...successor, startDate: "2026-08-20" },
            },
          },
        },
        {
          name: "third period overlaps a proposed range",
          seed: {
            periods: [
              target,
              successor,
              {
                ...target,
                id: "third",
                startDate: "2026-07-21",
                endDate: "2026-07-22",
              },
            ],
          },
        },
        {
          name: "outer successor continuity breaks",
          seed: {
            periods: [
              target,
              successor,
              {
                ...successor,
                id: "outer",
                predecessorPeriodId: successor.id,
                startDate: "2026-08-20",
                endDate: "2026-09-19",
              },
            ],
          },
          input: {
            ...command,
            successor: {
              ...command.successor,
              after: { ...command.successor.after, endDate: "2026-08-18" },
            },
          },
        },
        {
          name: "post-preview daily total is displaced",
          seed: { totalDates: { [successor.id]: ["2026-07-21"] } },
        },
        {
          name: "post-preview history is displaced",
          seed: { historyDates: { [successor.id]: ["2026-07-21"] } },
        },
      ];

      for (const conflict of conflicts) {
        const harness = createHarness(implementation, conflict.seed);
        const before = await harness.readPair();
        const failure = harness.update(conflict.input ?? command);

        await expect(failure, conflict.name).rejects.toMatchObject({
          code: "PERIOD_UPDATE_CONFLICT",
        });
        await expect(harness.readPair(), conflict.name).resolves.toEqual(
          before,
        );
      }
    },
  );

  it("does not revalidate dates in a trusted in-memory confirmation", async () => {
    const harness = createHarness("in-memory");
    const date = vi.spyOn(dailyEntry, "assertValidDate");
    try {
      await harness.update(command);
      expect(date).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("rejects an impossible one-row D1 result without accepting partial state", async () => {
    // Given a fake that reports an impossible affected-row count
    const harness = createHarness("d1", { linkedBoundaryChangesOverride: 1 });
    const before = await harness.readPair();

    const failure = harness.update(command);

    await expect(failure).rejects.toMatchObject({
      code: "LINKED_PERIOD_BOUNDARY_INVARIANT",
    });
    await expect(harness.readPair()).resolves.toEqual(before);
  });
});
