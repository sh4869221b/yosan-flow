import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createDayEntryControllerState } from "#lib/dashboard/day-entry-controller-state.svelte.ts";
import type { PeriodSummary } from "#lib/dashboard/controller-types.ts";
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

function createSequencedSubmissionHarness() {
  const firstResponse = Promise.withResolvers<Response>();
  const secondResponse = Promise.withResolvers<Response>();
  const publishedSummaries: PeriodSummary[] = [];
  const loadHistoryEffect = vi.fn(() => Effect.void);
  const fetchMock = vi
    .fn()
    .mockImplementationOnce(() => firstResponse.promise)
    .mockImplementationOnce(() => secondResponse.promise);
  let summary = createSummary(0, 0);
  vi.stubGlobal("fetch", fetchMock);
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
      publishedSummaries.push(nextSummary);
    },
  });

  return {
    controller,
    fetchMock,
    firstResponse,
    loadHistoryEffect,
    publishedSummaries,
    secondResponse,
    get summary() {
      return summary;
    },
  };
}

async function submitTwoDayEntries(
  harness: ReturnType<typeof createSequencedSubmissionHarness>,
  openNewModalSession = false,
): Promise<void> {
  harness.controller.openDayEntry({ date: "2026-07-12" });
  harness.controller.submitDayEntry({
    date: "2026-07-12",
    inputYen: 2_000,
    memo: "first",
  });
  await vi.waitFor(() => {
    expect(harness.fetchMock).toHaveBeenCalledTimes(1);
  });
  if (openNewModalSession) {
    harness.controller.openDayEntry({ date: "2026-07-13" });
  }
  harness.controller.submitDayEntry({
    date: "2026-07-13",
    inputYen: 3_000,
    memo: "second",
  });
  await vi.waitFor(() => {
    expect(harness.fetchMock).toHaveBeenCalledTimes(2);
  });
}

describe("day-entry controller modal generation", () => {
  it("keeps the newest state and refreshes history after a stale save completes", async () => {
    const firstSummary = createSummary(2_000, 0);
    const secondSummary = createSummary(2_000, 3_000);
    const harness = createSequencedSubmissionHarness();
    await submitTwoDayEntries(harness);

    harness.secondResponse.resolve(jsonResponse(secondSummary));
    await vi.waitFor(() => {
      expect(harness.summary).toEqual(secondSummary);
      expect(harness.loadHistoryEffect).toHaveBeenCalledTimes(1);
    });
    harness.firstResponse.resolve(jsonResponse(firstSummary));

    await settled(Promise.all(executions));
    expect(harness.loadHistoryEffect).toHaveBeenCalledTimes(2);
    expect(harness.publishedSummaries).toEqual([secondSummary]);
    expect(harness.summary).toEqual(secondSummary);
  });

  it("applies an older successful summary when the newer submission fails", async () => {
    const firstSummary = createSummary(2_000, 0);
    const harness = createSequencedSubmissionHarness();
    await submitTwoDayEntries(harness, true);

    harness.secondResponse.resolve(
      jsonResponse({ error: { message: "newer failed" } }, 503),
    );
    await vi.waitFor(() => {
      expect(harness.controller.modalError).toBe("newer failed");
    });
    harness.firstResponse.resolve(jsonResponse(firstSummary));

    await settled(Promise.all(executions));
    expect(harness.summary).toEqual(firstSummary);
  });

  it("applies successful summaries in normal submission order", async () => {
    const firstSummary = createSummary(2_000, 0);
    const secondSummary = createSummary(2_000, 3_000);
    const harness = createSequencedSubmissionHarness();
    await submitTwoDayEntries(harness, true);

    harness.firstResponse.resolve(jsonResponse(firstSummary));
    await vi.waitFor(() => {
      expect(harness.summary).toEqual(firstSummary);
    });
    harness.secondResponse.resolve(jsonResponse(secondSummary));

    await settled(Promise.all(executions));
    expect(harness.summary).toEqual(secondSummary);
    expect(harness.publishedSummaries).toEqual([firstSummary, secondSummary]);
  });

  it("applies an old save summary without mutating a newer modal session", async () => {
    const initialSummary = createSummary(0, 0);
    const returnedSummary = createSummary(2_000, 0);
    const successfulResponse = Promise.withResolvers<Response>();
    let summary = initialSummary;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => successfulResponse.promise),
    );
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
      memo: "old session",
    });
    await vi.waitFor(() => {
      expect(controller.modalSaving).toBe(true);
    });
    controller.openDayEntry({ date: "2026-07-13" });
    successfulResponse.resolve(jsonResponse(returnedSummary));

    await settled(executions[0]);
    expect(summary).toEqual(returnedSummary);
    expect(controller.modalOpen).toBe(true);
    expect(controller.selectedDate).toBe("2026-07-13");
    expect(controller.selectedRow?.usedYen).toBe(0);
    expect(controller.modalSaving).toBe(false);
    expect(controller.modalError).toBeNull();
  });

  it("does not publish an old save failure into a newer modal session", async () => {
    const failedResponse = Promise.withResolvers<Response>();
    let summary = createSummary(0, 0);
    vi.stubGlobal(
      "fetch",
      vi.fn(() => failedResponse.promise),
    );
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
      memo: "old session",
    });
    await vi.waitFor(() => {
      expect(controller.modalSaving).toBe(true);
    });

    controller.openDayEntry({ date: "2026-07-13" });
    failedResponse.resolve(
      jsonResponse({ error: { message: "old error" } }, 503),
    );

    await settled(executions[0]);
    expect(controller.modalOpen).toBe(true);
    expect(controller.selectedDate).toBe("2026-07-13");
    expect(controller.modalSaving).toBe(false);
    expect(controller.modalError).toBeNull();
  });
});
