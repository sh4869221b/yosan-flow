import { Deferred, Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDayEntryControllerState } from "#lib/dashboard/day-entry-controller-state.svelte.ts";
import type { PeriodSummary } from "#lib/dashboard/controller-types.ts";
import {
  createSummary as createTwoDaySummary,
  createSingleDaySummary,
  jsonResponse,
  createHistoryStub,
} from "./day-entry-controller-test-fixtures";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("day-entry controller refresh failure", () => {
  it("finishes a successful save before reconciliation completes", async () => {
    const summary = createSingleDaySummary("period-1", "2026-07-12", 2_000);
    const refreshResponse = Promise.withResolvers<Response>();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(summary))
      .mockImplementationOnce(() => refreshResponse.promise);
    vi.stubGlobal("fetch", fetchMock);
    const controller = createDayEntryControllerState({
      getDayEntryEpoch: () => "d".repeat(32),
      getSelectedPeriodId: () => "period-1",
      getSummary: () => summary,
      historyController: createHistoryStub(),
      setSummary: vi.fn(),
    });
    controller.openDayEntry({ date: "2026-07-12" });

    controller.submitDayEntry({
      date: "2026-07-12",
      inputYen: 2_000,
      memo: "committed without waiting",
    });

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(controller.modalOpen).toBe(false);
    expect(controller.modalSaving).toBe(false);
    refreshResponse.resolve(jsonResponse(summary));
  });

  it("reconciles the summary while history remains pending", async () => {
    const submittedSummary = createSingleDaySummary(
      "period-1",
      "2026-07-12",
      2_000,
    );
    const authoritativeSummary: PeriodSummary = {
      ...submittedSummary,
      plannedTotalYen: 5_000,
      remainingYen: 5_000,
      spentToDateYen: 5_000,
    };
    const historyFinished = Effect.runSync(Deferred.make<void>());
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(submittedSummary))
      .mockResolvedValueOnce(jsonResponse(authoritativeSummary));
    vi.stubGlobal("fetch", fetchMock);
    const setSummary = vi.fn();
    const loadHistoryEffect = vi.fn(() => Deferred.await(historyFinished));
    const controller = createDayEntryControllerState({
      getDayEntryEpoch: () => "d".repeat(32),
      getSelectedPeriodId: () => "period-1",
      getSummary: () => submittedSummary,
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
      inputYen: 2_000,
      memo: "reconcile without history",
    });

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(loadHistoryEffect).toHaveBeenCalledOnce());
    expect(controller.modalOpen).toBe(false);
    expect(controller.modalSaving).toBe(false);
    expect(setSummary).toHaveBeenLastCalledWith(authoritativeSummary);
    Effect.runSync(Deferred.succeed(historyFinished, undefined));
  });

  it("closes the modal after a successful save when summary refresh fails", async () => {
    const summary = createSingleDaySummary("period-1", "2026-07-12", 2_000);
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(summary))
        .mockResolvedValueOnce(jsonResponse({ error: {} }, 503)),
    );
    const controller = createDayEntryControllerState({
      getDayEntryEpoch: () => "d".repeat(32),
      getSelectedPeriodId: () => "period-1",
      getSummary: () => summary,
      historyController: createHistoryStub(),
      setSummary: vi.fn(),
    });
    controller.openDayEntry({ date: "2026-07-12" });

    controller.submitDayEntry({
      date: "2026-07-12",
      inputYen: 2_000,
      memo: "committed once",
    });

    await vi.waitFor(() => expect(controller.modalSaving).toBe(false));
    expect(controller.modalOpen).toBe(false);
  });
});

it("publishes a zero-yen recording even when the follow-up refresh fails", async () => {
  const before = createTwoDaySummary(0);
  const saved = {
    ...before,
    dailyRows: before.dailyRows.map((row, index) =>
      index === 0 ? { ...row, isRecorded: true } : row,
    ),
  };
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(jsonResponse(saved))
    .mockResolvedValueOnce(jsonResponse({ error: {} }, 503));
  vi.stubGlobal("fetch", fetchMock);
  let current = before;
  const controller = createDayEntryControllerState({
    getDayEntryEpoch: () => "d".repeat(32),
    getSelectedPeriodId: () => "period-1",
    getSummary: () => current,
    historyController: createHistoryStub(),
    setSummary: (summary) => {
      current = summary;
    },
  });
  controller.openDayEntry({ date: "2026-07-12" });
  controller.submitDayEntry({ date: "2026-07-12", inputYen: 0, memo: "zero" });
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  expect(current.dailyRows[0].isRecorded).toBe(true);
  expect(controller.selectedRow?.isRecorded).toBe(true);
});
