import { afterEach, describe, expect, it, vi } from "vitest";
import { createDayEntryControllerState } from "#lib/dashboard/day-entry-controller-state.svelte.ts";
import {
  createSingleDaySummary,
  jsonResponse,
  createHistoryStub,
} from "./day-entry-controller-test-fixtures";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("day-entry controller period submission sequence", () => {
  it("applies a successful save after a later save in another period", async () => {
    const periodAResponse = Promise.withResolvers<Response>();
    const periodAInitial = createSingleDaySummary("period-a", "2026-07-12", 0);
    const periodACommitted = createSingleDaySummary(
      "period-a",
      "2026-07-12",
      2_000,
    );
    const periodBInitial = createSingleDaySummary("period-b", "2026-07-13", 0);
    const periodBCommitted = createSingleDaySummary(
      "period-b",
      "2026-07-13",
      3_000,
    );
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => periodAResponse.promise)
      .mockResolvedValueOnce(jsonResponse(periodBCommitted))
      .mockResolvedValueOnce(jsonResponse({ error: {} }, 503))
      .mockResolvedValueOnce(jsonResponse({ error: {} }, 503));
    vi.stubGlobal("fetch", fetchMock);
    let selectedPeriodId = "period-a";
    let summary = periodAInitial;
    const controller = createDayEntryControllerState({
      getDayEntryEpoch: () => "d".repeat(32),
      getSelectedPeriodId: () => selectedPeriodId,
      getSummary: () => summary,
      historyController: createHistoryStub(),
      setSummary: (nextSummary) => {
        summary = nextSummary;
      },
    });

    controller.openDayEntry({ date: "2026-07-12" });
    controller.submitDayEntry({
      date: "2026-07-12",
      inputYen: 2_000,
      memo: "period A",
    });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    selectedPeriodId = "period-b";
    summary = periodBInitial;
    controller.openDayEntry({ date: "2026-07-13" });
    controller.submitDayEntry({
      date: "2026-07-13",
      inputYen: 3_000,
      memo: "period B",
    });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(summary).toEqual(periodBCommitted);

    selectedPeriodId = "period-a";
    summary = periodAInitial;
    periodAResponse.resolve(jsonResponse(periodACommitted));

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    await vi.waitFor(() => expect(summary).toEqual(periodACommitted));
  });
});
