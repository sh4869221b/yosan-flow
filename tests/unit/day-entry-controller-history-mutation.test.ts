import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createDayEntryControllerState } from "#lib/dashboard/day-entry-controller-state.svelte.ts";
import { createHistoryControllerState } from "#lib/dashboard/history-controller-state.svelte.ts";
import { createPeriodSummaryRevision } from "#lib/dashboard/period-summary-revision.ts";
import {
  createSingleDaySummary,
  jsonResponse,
  createHistory,
} from "./day-entry-controller-test-fixtures";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("rejects a save body captured before a history mutation", async () => {
  const staleSaveResponse = Promise.withResolvers<Response>();
  const staleSummary = createSingleDaySummary("period-1", "2026-07-12", 2_000);
  const editedSummary = createSingleDaySummary("period-1", "2026-07-12", 1_000);
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(jsonResponse({ histories: [] }))
    .mockImplementationOnce(() => staleSaveResponse.promise)
    .mockResolvedValueOnce(
      jsonResponse({ summary: editedSummary, histories: [] }),
    )
    .mockResolvedValueOnce(jsonResponse({ error: {} }, 503));
  vi.stubGlobal("fetch", fetchMock);
  let summary = createSingleDaySummary("period-1", "2026-07-12", 0);
  const dayEntryControllerRef: {
    current: ReturnType<typeof createDayEntryControllerState> | null;
  } = { current: null };
  const historyController = createHistoryControllerState({
    getSelectedDate: () => dayEntryControllerRef.current?.selectedDate ?? null,
    getSelectedPeriodId: () => "period-1",
    setSelectedRow: (row) => dayEntryControllerRef.current?.setSelectedRow(row),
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

  dayEntryController.openDayEntry({ date: "2026-07-12" });
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  dayEntryController.submitDayEntry({
    date: "2026-07-12",
    inputYen: 2_000,
    memo: "stale save",
  });
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  historyController.updateHistory({
    historyId: "history-1",
    inputYen: 1_000,
    memo: "edited",
  });
  await vi.waitFor(() => expect(summary).toEqual(editedSummary));

  staleSaveResponse.resolve(jsonResponse(staleSummary));

  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(5));
  await vi.waitFor(() => expect(summary).toEqual(editedSummary));
});

it("keeps another date history load while applying the period summary", async () => {
  const mutationResponse = Promise.withResolvers<Response>();
  const otherDateHistoryResponse = Promise.withResolvers<Response>();
  const mutationSummary = createSingleDaySummary(
    "period-1",
    "2026-07-12",
    1_000,
  );
  const originHistory = createHistory("origin-history", 1_000);
  const otherDateHistory = {
    ...createHistory("other-date-history", 500),
    date: "2026-07-13",
  };
  const fetchMock = vi
    .fn()
    .mockImplementationOnce(() => mutationResponse.promise)
    .mockImplementationOnce(() => otherDateHistoryResponse.promise);
  vi.stubGlobal("fetch", fetchMock);
  let selectedDate = "2026-07-12";
  const setSummary = vi.fn();
  const controller = createHistoryControllerState({
    getSelectedDate: () => selectedDate,
    getSelectedPeriodId: () => "period-1",
    setSelectedRow: vi.fn(),
    setSummary,
  });

  controller.updateHistory({
    historyId: "origin-history",
    inputYen: 1_000,
    memo: "origin edit",
  });
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  selectedDate = "2026-07-13";
  const otherDateLoad = Effect.runPromise(
    controller.loadHistoryEffect(selectedDate),
  );
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

  mutationResponse.resolve(
    jsonResponse({ summary: mutationSummary, histories: [originHistory] }),
  );
  await vi.waitFor(() =>
    expect(setSummary).toHaveBeenCalledWith(mutationSummary),
  );
  otherDateHistoryResponse.resolve(
    jsonResponse({ histories: [otherDateHistory] }),
  );
  await otherDateLoad;

  expect(controller.histories).toEqual([otherDateHistory]);
  expect(controller.historyLoading).toBe(false);
});

it("runs a newer add after an active history mutation", async () => {
  const staleMutationResponse = Promise.withResolvers<Response>();
  const staleMutationSummary = createSingleDaySummary(
    "period-1",
    "2026-07-12",
    500,
  );
  const latestSummary = createSingleDaySummary("period-1", "2026-07-12", 2_500);
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    switch (`${method} ${url}`) {
      case "PATCH /api/periods/period-1/days/2026-07-12/history/history-1":
        return staleMutationResponse.promise;
      case "POST /api/periods/period-1/days/2026-07-13/add":
      case "GET /api/periods/period-1":
        return Promise.resolve(jsonResponse(latestSummary));
      case "GET /api/periods/period-1/days/2026-07-12/history":
      case "GET /api/periods/period-1/days/2026-07-13/history":
        return Promise.resolve(jsonResponse({ histories: [] }));
      default:
        throw new Error(`Unexpected fetch: ${method} ${url}`);
    }
  });
  vi.stubGlobal("fetch", fetchMock);
  let summary = createSingleDaySummary("period-1", "2026-07-12", 0);
  const summaryRevision = createPeriodSummaryRevision();
  const dayEntryControllerRef: {
    current: ReturnType<typeof createDayEntryControllerState> | null;
  } = { current: null };
  const historyController = createHistoryControllerState(
    {
      getSelectedDate: () =>
        dayEntryControllerRef.current?.selectedDate ?? null,
      getSelectedPeriodId: () => "period-1",
      setSelectedRow: (row) =>
        dayEntryControllerRef.current?.setSelectedRow(row),
      setSummary: (nextSummary) => {
        summary = nextSummary;
      },
    },
    summaryRevision,
  );
  const dayEntryController = createDayEntryControllerState(
    {
      getDayEntryEpoch: () => "d".repeat(32),
      getSelectedPeriodId: () => "period-1",
      getSummary: () => summary,
      historyController,
      setSummary: (nextSummary) => {
        summary = nextSummary;
      },
    },
    summaryRevision,
  );
  dayEntryControllerRef.current = dayEntryController;

  dayEntryController.openDayEntry({ date: "2026-07-12" });
  await vi.waitFor(() => expect(historyController.historyLoading).toBe(false));
  historyController.updateHistory({
    historyId: "history-1",
    inputYen: 500,
    memo: "stale mutation",
  });
  await vi.waitFor(() =>
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === "PATCH"),
    ).toBe(true),
  );
  dayEntryController.openDayEntry({ date: "2026-07-13" });
  dayEntryController.submitDayEntry({
    date: "2026-07-13",
    inputYen: 2_000,
    memo: "newer add",
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(
    false,
  );

  staleMutationResponse.resolve(
    jsonResponse({ summary: staleMutationSummary, histories: [] }),
  );
  await vi.waitFor(() =>
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === "POST"),
    ).toBe(true),
  );
  await vi.waitFor(() => expect(summary).toEqual(latestSummary));
});
