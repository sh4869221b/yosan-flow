import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createDayEntryControllerState } from "#lib/dashboard/day-entry-controller-state.svelte.ts";
import {
  createSummary,
  jsonResponse,
  createHistoryStub,
} from "./day-entry-controller-test-fixtures";

import {
  captureClientEffects,
  settled,
} from "./period-controller-effect-fixture";

const executions = captureClientEffects();

describe("day-entry controller review races", () => {
  it("keeps the fullest concurrent summary when reconciliation fails", async () => {
    const firstResponse = Promise.withResolvers<Response>();
    const secondResponse = Promise.withResolvers<Response>();
    const partialSummary = createSummary(0, 3_000);
    const combinedSummary = createSummary(2_000, 3_000);
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => firstResponse.promise)
      .mockImplementationOnce(() => secondResponse.promise)
      .mockResolvedValueOnce(jsonResponse({ error: {} }, 503));
    vi.stubGlobal("fetch", fetchMock);
    let summary = createSummary(0);
    const controller = createDayEntryControllerState({
      getDayEntryEpoch: () => "d".repeat(32),
      getSelectedPeriodId: () => "period-1",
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
      memo: "first",
    });
    controller.openDayEntry({ date: "2026-07-13" });
    controller.submitDayEntry({
      date: "2026-07-13",
      inputYen: 3_000,
      memo: "second",
    });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    secondResponse.resolve(jsonResponse(partialSummary));
    await vi.waitFor(() => expect(summary).toEqual(partialSummary));
    firstResponse.resolve(jsonResponse(combinedSummary));

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(fetchMock).toHaveBeenLastCalledWith("/api/periods/period-1", {
      cache: "no-store",
      signal: expect.any(AbortSignal),
    });
    await settled(Promise.all(executions));
    expect(summary).toEqual(combinedSummary);
    expect(summary.dailyRows).toEqual([
      expect.objectContaining({ date: "2026-07-12", usedYen: 2_000 }),
      expect.objectContaining({ date: "2026-07-13", usedYen: 3_000 }),
    ]);
  });

  it("refreshes history when the submitted date is reopened before save completion", async () => {
    const saveResponse = Promise.withResolvers<Response>();
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockImplementationOnce(() => saveResponse.promise)
        .mockResolvedValueOnce(jsonResponse(createSummary(2_000))),
    );
    let summary = createSummary(0);
    const loadHistoryEffect = vi.fn(() => Effect.void);
    const controller = createDayEntryControllerState({
      getDayEntryEpoch: () => "d".repeat(32),
      getSelectedPeriodId: () => "period-1",
      getSummary: () => summary,
      historyController: {
        getMutationSequence: () => 0,
        loadHistory: vi.fn(),
        loadHistoryEffect,
        resetHistories: vi.fn(),
      },
      setSummary: (nextSummary) => {
        summary = nextSummary;
      },
    });

    controller.openDayEntry({ date: "2026-07-12" });
    controller.submitDayEntry({
      date: "2026-07-12",
      inputYen: 2_000,
      memo: "old",
    });
    controller.openDayEntry({ date: "2026-07-12" });
    controller.modalInputYen = "3000";
    saveResponse.resolve(jsonResponse(createSummary(2_000)));

    await settled(executions[0]);
    expect(loadHistoryEffect).toHaveBeenCalledTimes(1);
    expect(controller.modalOpen).toBe(true);
    expect(controller.selectedRow?.usedYen).toBe(2_000);
    expect(controller.modalInputYen).toBe("3000");
  });

  it("reconciles the newly selected date without refreshing the old history or losing the draft", async () => {
    let summary = createSummary(0, 20);
    const savedSummary = createSummary(10, 20);
    const refreshedSummary = createSummary(10, 50);
    const refreshResponse = Promise.withResolvers<Response>();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(savedSummary))
      .mockImplementationOnce(() => refreshResponse.promise);
    vi.stubGlobal("fetch", fetchMock);
    const loadHistoryEffect = vi.fn(() => Effect.void);
    const setSummary = vi.fn((nextSummary: typeof summary) => {
      summary = nextSummary;
    });
    const controller = createDayEntryControllerState({
      getDayEntryEpoch: () => "d".repeat(32),
      getSelectedPeriodId: () => "period-1",
      getSummary: () => summary,
      historyController: {
        getMutationSequence: () => 0,
        loadHistory: vi.fn(),
        loadHistoryEffect,
        resetHistories: vi.fn(),
      },
      setSummary,
    });
    controller.openDayEntry({ date: "2026-07-12" });
    controller.submitDayEntry({
      date: "2026-07-12",
      inputYen: 10,
      memo: "old date",
    });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    controller.openDayEntry({ date: "2026-07-13" });
    controller.modalInputYen = "5";
    controller.modalMemo = "new date draft";
    expect(controller.selectedRow?.usedYen).toBe(20);
    refreshResponse.resolve(jsonResponse(refreshedSummary));

    await settled(executions[0]);
    expect(setSummary).toHaveBeenCalledTimes(2);
    expect(summary).toEqual(refreshedSummary);
    expect(controller.selectedDate).toBe("2026-07-13");
    expect(controller.selectedRow?.usedYen).toBe(50);
    expect(controller.modalOpen).toBe(true);
    expect(controller.modalInputYen).toBe("5");
    expect(controller.modalMemo).toBe("new date draft");
    expect(controller.modalPreviewAfterYen).toBe(55);
    expect(controller.modalPreviewRemainingYen).toBe(9_935);
    expect(loadHistoryEffect).not.toHaveBeenCalled();
  });

  it("does not apply an older authoritative refresh after a newer save", async () => {
    const firstRefresh = Promise.withResolvers<Response>();
    const firstSummary = createSummary(2_000);
    const secondSummary = createSummary(5_000);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(firstSummary))
      .mockImplementationOnce(() => firstRefresh.promise)
      .mockResolvedValueOnce(jsonResponse(secondSummary))
      .mockResolvedValueOnce(jsonResponse(secondSummary));
    vi.stubGlobal("fetch", fetchMock);
    let summary = createSummary(0);
    const controller = createDayEntryControllerState({
      getDayEntryEpoch: () => "d".repeat(32),
      getSelectedPeriodId: () => "period-1",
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
      memo: "first",
    });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    controller.openDayEntry({ date: "2026-07-12" });
    controller.submitDayEntry({
      date: "2026-07-12",
      inputYen: 3_000,
      memo: "second",
    });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    await settled(executions[1]);
    expect(summary).toEqual(secondSummary);

    firstRefresh.resolve(jsonResponse(firstSummary));

    await settled(executions[0]);
    expect(summary).toEqual(secondSummary);
  });

  it("does not apply save state after the selected period changes", async () => {
    const saveResponse = Promise.withResolvers<Response>();
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockImplementationOnce(() => saveResponse.promise)
        .mockResolvedValueOnce(jsonResponse(createSummary(2_000))),
    );
    let selectedPeriodId = "period-1";
    const periodTwoSummary = { ...createSummary(0), periodId: "period-2" };
    let summary = periodTwoSummary;
    const loadHistoryEffect = vi.fn(() => Effect.void);
    const controller = createDayEntryControllerState({
      getDayEntryEpoch: () => "d".repeat(32),
      getSelectedPeriodId: () => selectedPeriodId,
      getSummary: () => summary,
      historyController: {
        getMutationSequence: () => 0,
        loadHistory: vi.fn(),
        loadHistoryEffect,
        resetHistories: vi.fn(),
      },
      setSummary: (nextSummary) => {
        summary = nextSummary;
      },
    });

    summary = createSummary(0);
    controller.openDayEntry({ date: "2026-07-12" });
    controller.submitDayEntry({
      date: "2026-07-12",
      inputYen: 2_000,
      memo: "old period",
    });
    selectedPeriodId = "period-2";
    summary = periodTwoSummary;
    saveResponse.resolve(jsonResponse(createSummary(2_000)));

    await settled(executions[0]);
    expect(summary).toEqual(periodTwoSummary);
    expect(loadHistoryEffect).not.toHaveBeenCalled();
  });
});
