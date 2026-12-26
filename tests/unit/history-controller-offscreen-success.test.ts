import { Effect, Fiber } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createHistoryControllerState } from "#lib/dashboard/history-controller-state.svelte.ts";
import {
  createSummary,
  jsonResponse,
  createHistory,
} from "./day-entry-controller-test-fixtures";

afterEach(() => vi.unstubAllGlobals());

it.each(["PATCH", "DELETE"] as const)(
  "restores an off-screen successful %s body before a slow history reload",
  async (method) => {
    const firstDate = "2026-07-12";
    const secondDate = "2026-07-13";
    const committedHistory = createHistory("COMMITTED", 500, firstDate);
    const secondDateHistory = createHistory("SECOND_DATE", 500, secondDate);
    let selectedDate = firstDate;
    const mutationResponse = Promise.withResolvers<Response>();
    const slowReload = Promise.withResolvers<Response>();
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => mutationResponse.promise)
      .mockResolvedValueOnce(jsonResponse({ histories: [secondDateHistory] }))
      .mockImplementationOnce(() => slowReload.promise);
    vi.stubGlobal("fetch", fetchMock);
    const controller = createHistoryControllerState({
      getSelectedDate: () => selectedDate,
      getSelectedPeriodId: () => "period-1",
      getSummary: () => createSummary(0),
      setSelectedRow: vi.fn(),
      setSummary: vi.fn(),
    });

    if (method === "PATCH") {
      controller.updateHistory({
        historyId: "history-1",
        inputYen: 500,
        memo: "committed",
      });
    } else {
      controller.deleteHistory({ historyId: "history-1" });
    }
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    selectedDate = secondDate;
    await Effect.runPromise(controller.loadHistoryEffect(secondDate));
    mutationResponse.resolve(
      jsonResponse({
        summary: createSummary(500),
        histories: [committedHistory],
      }),
    );
    await vi.waitFor(() => expect(controller.historyMutatingId).toBeNull());
    expect(controller.histories).toEqual([secondDateHistory]);

    selectedDate = firstDate;
    const reload = Effect.runFork(controller.loadHistoryEffect(firstDate));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));

    expect(controller.histories).toEqual([committedHistory]);
    slowReload.resolve(jsonResponse({ error: {} }, 503));
    await Effect.runPromise(Fiber.join(reload));
    expect(controller.histories).toEqual([committedHistory]);
  },
);
