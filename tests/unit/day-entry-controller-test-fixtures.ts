import { Effect } from "effect";
import { vi } from "vitest";
import type { HistoryItem } from "#lib/dashboard/types.ts";
import type {
  PeriodOption,
  PeriodSummary,
} from "#lib/dashboard/controller-types.ts";

export function createSummary(
  firstDateUsedYen: number,
  secondDateUsedYen = 0,
): PeriodSummary {
  return {
    periodId: "period-1",
    startDate: "2026-07-12",
    endDate: "2026-07-13",
    budgetYen: 10_000,
    status: "active",
    periodLengthDays: 2,
    spentToDateYen: firstDateUsedYen + secondDateUsedYen,
    plannedTotalYen: firstDateUsedYen + secondDateUsedYen,
    remainingYen: 10_000 - firstDateUsedYen - secondDateUsedYen,
    overspentYen: 0,
    todayRecommendedYen: 5_000,
    varianceFromRecommendationYen: 0,
    remainingAfterDayYenPreview: 10_000,
    daysRemaining: 2,
    foodPace: {
      status: "on_track",
      baseDailyYen: 5_000,
      todayBonusYen: 0,
      adjustmentYen: 0,
      totalAdjustmentYen: 0,
      todayAllowanceYen: 5_000,
      usedTodayYen: firstDateUsedYen,
      todayRemainingYen: 5_000 - firstDateUsedYen,
    },
    dailyRows: [
      {
        date: "2026-07-12",
        label: "today",
        usedYen: firstDateUsedYen,
        isRecorded: firstDateUsedYen > 0,
        recommendedYen: 5_000,
      },
      {
        date: "2026-07-13",
        label: "planned",
        usedYen: secondDateUsedYen,
        isRecorded: secondDateUsedYen > 0,
        recommendedYen: 5_000,
      },
    ],
  };
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json" },
    status,
  });
}

export function createSingleDaySummary(
  periodId: string,
  date: string,
  usedYen: number,
): PeriodSummary {
  return {
    periodId,
    startDate: date,
    endDate: date,
    budgetYen: 10_000,
    status: "active",
    periodLengthDays: 1,
    spentToDateYen: usedYen,
    plannedTotalYen: usedYen,
    remainingYen: 10_000 - usedYen,
    overspentYen: 0,
    todayRecommendedYen: 10_000,
    varianceFromRecommendationYen: 0,
    remainingAfterDayYenPreview: 10_000 - usedYen,
    daysRemaining: 1,
    foodPace: {
      status: "on_track",
      baseDailyYen: 10_000,
      todayBonusYen: 0,
      adjustmentYen: 0,
      totalAdjustmentYen: 0,
      todayAllowanceYen: 10_000,
      usedTodayYen: usedYen,
      todayRemainingYen: 10_000 - usedYen,
    },
    dailyRows: [
      {
        date,
        label: "today",
        usedYen,
        isRecorded: usedYen > 0,
        recommendedYen: 10_000,
      },
    ],
  };
}

export function createHistory(
  id: string,
  inputYen = 500,
  date = "2026-07-12",
): HistoryItem {
  return {
    id,
    date,
    operationType: "add",
    inputYen,
    beforeTotalYen: 0,
    afterTotalYen: inputYen,
    memo: id,
    createdAt: "2026-07-12T00:00:00.000Z",
  };
}

export const testPeriod: Readonly<PeriodOption> = {
  id: "period-1",
  startDate: "2026-07-12",
  endDate: "2026-07-13",
  budgetYen: 10_000,
  status: "active",
  predecessorPeriodId: null,
  createdAt: "2026-07-12T00:00:00.000Z",
  updatedAt: "2026-07-12T00:00:00.000Z",
};

export function forPeriod(
  summary: PeriodSummary,
  periodId: string,
): PeriodSummary {
  return { ...summary, periodId };
}

export function withBudget(
  summary: PeriodSummary,
  budgetYen: number,
): PeriodSummary {
  return { ...summary, budgetYen };
}

export function invalidJsonResponse(): Response {
  return new Response("{", {
    headers: { "content-type": "application/json" },
    status: 200,
  });
}

export function createHistoryStub() {
  return {
    getMutationSequence: () => 0,
    loadHistory: vi.fn(),
    loadHistoryEffect: () => Effect.void,
    resetHistories: vi.fn(),
  };
}
