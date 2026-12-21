import { expect, it } from "vitest";
import { calculatePeriodSummary } from "#lib/server/services/period-summary/period-summary-calculator.ts";

const period = {
  id: "dashboard",
  status: "active" as const,
  startDate: "2026-06-21",
  endDate: "2026-07-20",
  budgetYen: 120_000,
  predecessorPeriodId: null,
  createdAt: "2026-06-21T00:00:00.000Z",
  updatedAt: "2026-06-21T00:00:00.000Z",
};

function summary(jstToday: string, spending: [string, number][] = []) {
  return calculatePeriodSummary(period, {
    jstToday,
    dailyTotals: spending.map(([date, totalUsedYen]) => ({
      date,
      totalUsedYen,
      budgetPeriodId: period.id,
    })),
  });
}

it("keeps the entire prior-day bonus even after today's spending", () => {
  const { foodPace } = summary("2026-06-22", [["2026-06-22", 800]]);
  expect(foodPace).toMatchObject({
    status: "bonus",
    baseDailyYen: 4_000,
    todayBonusYen: 4_000,
    todayAllowanceYen: 8_000,
    todayRemainingYen: 7_200,
  });
});

it("distributes a 9,800 yen shortfall exactly over 27 days, starting today", () => {
  const result = summary("2026-06-24", [
    ["2026-06-21", 12_000],
    ["2026-06-22", 9_800],
    ["2026-06-24", 800],
  ]);
  expect(result.foodPace).toMatchObject({
    status: "adjustment",
    totalAdjustmentYen: 9_800,
    adjustmentYen: 363,
    todayAllowanceYen: 3_637,
    todayRemainingYen: 2_837,
  });
  // The first 26 days absorb an extra yen. The last day must not lose it.
  const remaining = result.dailyRows.slice(3).map((row) => row.recommendedYen);
  expect(remaining).toEqual([...Array(26).fill(3_637), 3_638]);
  expect(remaining.reduce((total, yen) => total + yen, 0)).toBe(98_200);
});

it("includes today's overspend immediately but changes the pace only tomorrow", () => {
  const spending: [string, number][] = [[period.startDate, 120_500]];
  const today = summary(period.startDate, spending);
  expect(today).toMatchObject({
    remainingYen: -500,
    overspentYen: 500,
    foodPace: {
      todayAllowanceYen: 4_000,
      todayRemainingYen: -116_500,
      totalAdjustmentYen: 0,
    },
  });
  expect(summary("2026-06-22", spending).foodPace).toMatchObject({
    status: "adjustment",
    todayAllowanceYen: 0,
    totalAdjustmentYen: 116_500,
  });
});

it.each(["2026-06-20", "2026-07-21"])(
  "has no allowance outside the inclusive period on %s",
  (today) => {
    const result = summary(today, [[period.startDate, 500]]);
    expect(result.plannedTotalYen).toBe(500);
    expect(result.todayRecommendedYen).toBe(0);
    expect(result.foodPace).toMatchObject({
      status: "on_track",
      todayAllowanceYen: 0,
      todayBonusYen: 0,
      totalAdjustmentYen: 0,
    });
  },
);
