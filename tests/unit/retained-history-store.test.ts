import { expect, it } from "vitest";
import { createRetainedHistoryStore } from "#lib/dashboard/retained-history-store.ts";
import {
  createSummary,
  createHistory,
} from "./day-entry-controller-test-fixtures";

it("evicts the oldest retained histories when more than 32 dates are retained", () => {
  const store = createRetainedHistoryStore();
  const summary = createSummary(0);
  const histories = Array.from({ length: 64 }, (_, index) =>
    createHistory(`history-${index}`, 500, `date-${index}`),
  );
  for (const history of histories) {
    store.retain(
      summary.periodId,
      history.date,
      { histories: [history], summary },
      0,
      1,
    );
  }

  expect(
    store.replay(summary.periodId, "date-0", 0, 1, summary).histories,
  ).toBeNull();
  expect(
    store.replay(summary.periodId, "date-63", 0, 1, summary).histories,
  ).toEqual([histories[63]]);
});
