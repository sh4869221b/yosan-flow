import { afterEach, describe, expect, it, vi } from "vitest";
import { createDayEntryControllerState } from "#lib/dashboard/day-entry-controller-state.svelte.ts";
import type { PeriodSummary } from "#lib/dashboard/controller-types.ts";
import {
  createSingleDaySummary,
  jsonResponse,
  createHistoryStub,
} from "./day-entry-controller-test-fixtures";

afterEach(() => {
  vi.unstubAllGlobals();
});

function createControllerState(
  getSelectedPeriodId: () => string,
  getSummary: () => PeriodSummary,
  setSummary: (summary: PeriodSummary) => void,
) {
  return createDayEntryControllerState({
    getDayEntryEpoch: () => "d".repeat(32),
    getSelectedPeriodId,
    getSummary,
    historyController: createHistoryStub(),
    setSummary,
  });
}

describe("day-entry controller latest successful response", () => {
  it("tracks a same-period success while another period is selected", async () => {
    const olderResponse = Promise.withResolvers<Response>();
    const newerResponse = Promise.withResolvers<Response>();
    const olderSummary = createSingleDaySummary(
      "period-a",
      "2026-07-12",
      2_000,
    );
    const newerSummary = createSingleDaySummary(
      "period-a",
      "2026-07-12",
      5_000,
    );
    const periodBSummary = createSingleDaySummary("period-b", "2026-07-12", 0);
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => olderResponse.promise)
      .mockImplementationOnce(() => newerResponse.promise)
      .mockResolvedValueOnce(jsonResponse({ error: {} }, 503));
    vi.stubGlobal("fetch", fetchMock);
    let selectedPeriodId = "period-a";
    let summary = createSingleDaySummary("period-a", "2026-07-12", 0);
    const controller = createControllerState(
      () => selectedPeriodId,
      () => summary,
      (nextSummary) => {
        summary = nextSummary;
      },
    );

    controller.openDayEntry({ date: "2026-07-12" });
    controller.submitDayEntry({
      date: "2026-07-12",
      inputYen: 2_000,
      memo: "older",
    });
    controller.openDayEntry({ date: "2026-07-12" });
    controller.submitDayEntry({
      date: "2026-07-12",
      inputYen: 3_000,
      memo: "newer",
    });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    selectedPeriodId = "period-b";
    summary = periodBSummary;
    newerResponse.resolve(jsonResponse(newerSummary));
    await vi.waitFor(() => expect(controller.modalSaving).toBe(false));

    selectedPeriodId = "period-a";
    summary = newerSummary;
    olderResponse.resolve(jsonResponse(olderSummary));

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    await vi.waitFor(() => expect(summary).toEqual(newerSummary));
  });

  it("does not update a reopened modal from a rejected stale response", async () => {
    const olderResponse = Promise.withResolvers<Response>();
    const olderSummary = createSingleDaySummary(
      "period-a",
      "2026-07-12",
      2_000,
    );
    const newerSummary = createSingleDaySummary(
      "period-a",
      "2026-07-12",
      5_000,
    );
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => olderResponse.promise)
      .mockResolvedValueOnce(jsonResponse(newerSummary))
      .mockResolvedValueOnce(jsonResponse({ error: {} }, 503));
    vi.stubGlobal("fetch", fetchMock);
    let summary = createSingleDaySummary("period-a", "2026-07-12", 0);
    const controller = createControllerState(
      () => "period-a",
      () => summary,
      (nextSummary) => {
        summary = nextSummary;
      },
    );

    controller.openDayEntry({ date: "2026-07-12" });
    controller.submitDayEntry({
      date: "2026-07-12",
      inputYen: 2_000,
      memo: "older",
    });
    controller.openDayEntry({ date: "2026-07-12" });
    controller.submitDayEntry({
      date: "2026-07-12",
      inputYen: 3_000,
      memo: "newer",
    });
    await vi.waitFor(() => expect(summary).toEqual(newerSummary));
    await vi.waitFor(() => expect(controller.modalOpen).toBe(false));
    controller.openDayEntry({ date: "2026-07-12" });

    olderResponse.resolve(jsonResponse(olderSummary));

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    await vi.waitFor(() => expect(controller.selectedRow?.usedYen).toBe(5_000));
  });
});
