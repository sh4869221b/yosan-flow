import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createDayEntryControllerState } from "#lib/dashboard/day-entry-controller-state.svelte.ts";
import { createHistoryControllerState } from "#lib/dashboard/history-controller-state.svelte.ts";

import {
  captureClientEffects,
  settled,
} from "./period-controller-effect-fixture";
import {
  createSingleDaySummary,
  jsonResponse,
  createHistory,
} from "./day-entry-controller-test-fixtures";

const executions = captureClientEffects();

describe("dashboard history mutation races", () => {
  it("does not let add reconciliation overwrite a later history mutation", async () => {
    const staleSummary = createSingleDaySummary(
      "period-1",
      "2026-07-12",
      2_000,
    );
    const editedSummary = createSingleDaySummary(
      "period-1",
      "2026-07-12",
      1_000,
    );
    const staleRefresh = Promise.withResolvers<Response>();
    const originalHistory = createHistory("history-1", 2_000);
    const editedHistory = createHistory("history-1", 1_000);
    let currentHistories = [originalHistory];
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      switch (`${method} ${url}`) {
        case "POST /api/periods/period-1/days/2026-07-12/add":
          return Promise.resolve(jsonResponse(staleSummary));
        case "GET /api/periods/period-1":
          return staleRefresh.promise;
        case "GET /api/periods/period-1/days/2026-07-12/history":
          return Promise.resolve(jsonResponse({ histories: currentHistories }));
        case "PATCH /api/periods/period-1/days/2026-07-12/history/history-1":
          currentHistories = [editedHistory];
          return Promise.resolve(
            jsonResponse({
              summary: editedSummary,
              histories: currentHistories,
            }),
          );
        default:
          throw new Error(`Unexpected fetch: ${method} ${url}`);
      }
    });
    vi.stubGlobal("fetch", fetchMock);
    let summary = createSingleDaySummary("period-1", "2026-07-12", 0);
    const dayEntryControllerRef: {
      current: ReturnType<typeof createDayEntryControllerState> | null;
    } = { current: null };
    const historyController = createHistoryControllerState({
      getSelectedDate: () =>
        dayEntryControllerRef.current?.selectedDate ?? null,
      getSelectedPeriodId: () => "period-1",
      setSelectedRow: (row) =>
        dayEntryControllerRef.current?.setSelectedRow(row),
      setSummary: (nextSummary) => {
        summary = nextSummary;
      },
    });
    const dayEntryController = createDayEntryControllerState({
      getDayEntryEpoch: () => "d".repeat(32),
      getSelectedPeriodId: () => "period-1",
      getSummary: () => summary,
      historyController,
      setSummary: (nextSummary) => {
        summary = nextSummary;
      },
    });
    dayEntryControllerRef.current = dayEntryController;

    dayEntryController.submitDayEntry({
      date: "2026-07-12",
      inputYen: 2_000,
      memo: "saved",
    });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    dayEntryController.openDayEntry({ date: "2026-07-12" });
    await vi.waitFor(() =>
      expect(historyController.histories).toEqual([originalHistory]),
    );
    await historyController.updateHistory({
      historyId: "history-1",
      inputYen: 1_000,
      memo: "edited",
    });
    expect(summary).toEqual(editedSummary);

    staleRefresh.resolve(jsonResponse(staleSummary));
    await settled(executions[0]);
    expect(
      fetchMock.mock.calls.filter(([input]) =>
        String(input).endsWith("/history"),
      ),
    ).toHaveLength(2);

    expect(summary).toEqual(editedSummary);
    expect(dayEntryController.selectedRow?.usedYen).toBe(1_000);
  });

  it("does not let an older history load overwrite a later mutation", async () => {
    const staleLoad = Promise.withResolvers<Response>();
    const oldHistory = createHistory("history-1", 2_000);
    const editedHistory = createHistory("history-1", 1_000);
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => staleLoad.promise)
      .mockResolvedValueOnce(
        jsonResponse({
          summary: createSingleDaySummary("period-1", "2026-07-12", 1_000),
          histories: [editedHistory],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const controller = createHistoryControllerState({
      getSelectedDate: () => "2026-07-12",
      getSelectedPeriodId: () => "period-1",
      setSelectedRow: vi.fn(),
      setSummary: vi.fn(),
    });

    const loading = Effect.runPromise(
      controller.loadHistoryEffect("2026-07-12"),
    );
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    await controller.updateHistory({
      historyId: "history-1",
      inputYen: 1_000,
      memo: "edited",
    });
    expect(controller.histories).toEqual([editedHistory]);
    staleLoad.resolve(jsonResponse({ histories: [oldHistory] }));
    await loading;

    expect(controller.histories).toEqual([editedHistory]);
  });

  it("does not let a settled mutation invalidate another period history load", async () => {
    const mutationResponse = Promise.withResolvers<Response>();
    const periodBHistoryResponse = Promise.withResolvers<Response>();
    const periodAHistory = createHistory("period-a-history", 1_000);
    const periodBHistory = createHistory("period-b-history", 500);
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => mutationResponse.promise)
      .mockImplementationOnce(() => periodBHistoryResponse.promise);
    vi.stubGlobal("fetch", fetchMock);
    let selectedPeriodId = "period-a";
    const setSummary = vi.fn();
    const controller = createHistoryControllerState({
      getSelectedDate: () => "2026-07-12",
      getSelectedPeriodId: () => selectedPeriodId,
      setSelectedRow: vi.fn(),
      setSummary,
    });

    const mutation = controller.updateHistory({
      historyId: "period-a-history",
      inputYen: 1_000,
      memo: "period A",
    });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    selectedPeriodId = "period-b";
    const periodBLoad = Effect.runPromise(
      controller.loadHistoryEffect("2026-07-12"),
    );
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    mutationResponse.resolve(
      jsonResponse({
        summary: createSingleDaySummary("period-a", "2026-07-12", 1_000),
        histories: [periodAHistory],
      }),
    );
    await mutation;
    expect(controller.historyMutatingId).toBeNull();
    periodBHistoryResponse.resolve(
      jsonResponse({ histories: [periodBHistory] }),
    );
    await periodBLoad;

    expect(controller.histories).toEqual([periodBHistory]);
    expect(controller.historyLoading).toBe(false);
    expect(setSummary).not.toHaveBeenCalled();
  });
});
