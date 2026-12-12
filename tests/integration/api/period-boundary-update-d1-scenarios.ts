import { describe, expect, it, vi } from "vitest";
import {
  SUCCESSOR_ID,
  TARGET_ID,
  UPDATE_REQUEST,
  createD1BoundaryHarness,
  type PreviewBody,
} from "./period-boundary-update-fixture";

const UPDATE_CONFLICT = {
  error: {
    code: "PERIOD_UPDATE_CONFLICT",
    message: "確認後に予算期間が変更されたため、もう一度操作してください。",
  },
} as const;

describe("linked period boundary default D1 handler", () => {
  it("skips boundary preflight reads for a budget-only update", async () => {
    const preparedSql: string[] = [];
    const harness = createD1BoundaryHarness({ preparedSql });
    const response = await harness.put(
      { startDate: "2026-07-21", endDate: "2026-08-19", budgetYen: 81_000 },
      SUCCESSOR_ID,
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ budgetYen: 81_000 });
    const successorReads = preparedSql.filter((sql) =>
      /^select .*where "budget_periods"\."predecessor_period_id" = \?/i.test(
        sql,
      ),
    );
    expect(successorReads).toHaveLength(1);
  });

  it("uses the same preview and atomic confirmation", async () => {
    // Given
    const harness = createD1BoundaryHarness();

    // When
    const previewResponse = await harness.put(UPDATE_REQUEST);
    const preview: PreviewBody = await previewResponse.json();
    const beforeResponse = await harness.list();
    const confirmResponse = await harness.put({
      ...UPDATE_REQUEST,
      confirmation: preview.proposal,
    });

    // Then
    expect(previewResponse.status).toBe(409);
    await expect(beforeResponse.json()).resolves.toMatchObject({
      periods: [
        { id: TARGET_ID, endDate: "2026-07-20" },
        { id: SUCCESSOR_ID, startDate: "2026-07-21" },
      ],
    });
    expect(confirmResponse.status).toBe(200);
    await expect(confirmResponse.json()).resolves.toMatchObject({
      periodId: TARGET_ID,
      endDate: "2026-07-21",
    });
    await expect((await harness.list()).json()).resolves.toMatchObject({
      periods: [
        { id: TARGET_ID, endDate: "2026-07-21", budgetYen: 110_000 },
        { id: SUCCESSOR_ID, startDate: "2026-07-22", budgetYen: 80_000 },
      ],
    });
  });

  it.each(["totalDates", "historyDates"] as const)(
    "rejects displaced successor %s during batched preflight",
    async (entryDates) => {
      const harness = createD1BoundaryHarness({
        [entryDates]: { [SUCCESSOR_ID]: ["2026-07-21"] },
      });
      const batch = vi.spyOn(harness.db, "batch");

      const response = await harness.put(UPDATE_REQUEST);

      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toMatchObject({
        error: { code: "PERIOD_HAS_OUT_OF_RANGE_ENTRIES" },
      });
      expect(batch.mock.calls.map(([statements]) => statements.length)).toEqual(
        [2, 2],
      );
    },
  );

  it.each([
    [
      TARGET_ID,
      { startDate: "2026-06-21", endDate: "2026-07-19", budgetYen: 100_000 },
    ],
    [
      SUCCESSOR_ID,
      { startDate: "2026-07-20", endDate: "2026-08-19", budgetYen: 80_000 },
    ],
  ])("confirms the earlier boundary from %s", async (periodId, request) => {
    const harness = createD1BoundaryHarness();
    const response = await harness.put(request, periodId);
    expect(response.status).toBe(409);
    const preview: PreviewBody = await response.json();
    const confirm = await harness.put(
      { ...request, confirmation: preview.proposal },
      periodId,
    );
    expect(confirm.status).toBe(200);
    expect(await confirm.json()).toMatchObject({ periodId });
    expect(await (await harness.list()).json()).toMatchObject({
      periods: [{ endDate: "2026-07-19" }, { startDate: "2026-07-20" }],
    });
  });

  it("rejects stale confirmation", async () => {
    // Given
    const harness = createD1BoundaryHarness();
    const preview: PreviewBody = await (
      await harness.put(UPDATE_REQUEST)
    ).json();
    expect(
      (
        await harness.put(
          {
            startDate: "2026-07-21",
            endDate: "2026-08-19",
            budgetYen: 81_000,
          },
          SUCCESSOR_ID,
        )
      ).status,
    ).toBe(200);

    // When
    const response = await harness.put({
      ...UPDATE_REQUEST,
      confirmation: preview.proposal,
    });

    // Then
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual(UPDATE_CONFLICT);
    await expect((await harness.list()).json()).resolves.toMatchObject({
      periods: [
        { id: TARGET_ID, endDate: "2026-07-20", budgetYen: 100_000 },
        { id: SUCCESSOR_ID, startDate: "2026-07-21", budgetYen: 81_000 },
      ],
    });
  });
});
