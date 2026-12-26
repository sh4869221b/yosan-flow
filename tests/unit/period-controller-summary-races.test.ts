import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import {
  captureClientEffects,
  settled,
} from "./period-controller-effect-fixture";
import { createDayEntryControllerState } from "#lib/dashboard/day-entry-controller-state.svelte.ts";
import { createDayEntrySyncState } from "#lib/dashboard/day-entry-sync-state.svelte.ts";
import { createPeriodControllerState } from "#lib/dashboard/period-controller-state.svelte.ts";
import { createPeriodSummaryRevision } from "#lib/dashboard/period-summary-revision.ts";
import type { PeriodSummary } from "#lib/dashboard/controller-types.ts";
import {
  createSummary,
  jsonResponse,
  testPeriod as period,
  withBudget,
  createHistoryStub,
} from "./day-entry-controller-test-fixtures";

const executions = captureClientEffects();

function createPeriodController(
  summary: PeriodSummary,
  summaryRevision = createPeriodSummaryRevision(),
  periods = [period],
) {
  return createPeriodControllerState(
    {
      today: "2026-07-12",
      periods,
      selectedPeriodId: period.id,
      summary,
    },
    summaryRevision,
  );
}

it("discards a period GET captured before a newer summary publication", async () => {
  const staleResponse = Promise.withResolvers<Response>();
  const started = Promise.withResolvers<void>();
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      started.resolve();
      return staleResponse.promise;
    }),
  );
  const summaryRevision = createPeriodSummaryRevision();
  const staleSummary = createSummary(0);
  const newerSummary = createSummary(2_000);
  const controller = createPeriodController(staleSummary, summaryRevision);

  controller.handleSelectPeriod({ periodId: period.id });
  try {
    await settled(started.promise);
    expect(fetch).toHaveBeenCalledOnce();
    summaryRevision.publish(newerSummary, controller.setSummary);
  } finally {
    staleResponse.resolve(jsonResponse(staleSummary));
    await settled(executions[0]);
  }
  expect(controller.summaryLoading).toBe(false);
  expect(controller.summary).toEqual(newerSummary);
});

it("reconciles a period PUT body captured before a newer summary", async () => {
  const putResponse = Promise.withResolvers<Response>();
  const listResponse = Promise.withResolvers<Response>();
  const putStarted = Promise.withResolvers<void>();
  const listStarted = Promise.withResolvers<void>();
  const summaryRevision = createPeriodSummaryRevision();
  const initialSummary = createSummary(0);
  const newerAddSummary = createSummary(2_000);
  const stalePutSummary = withBudget(initialSummary, 12_000);
  const authoritativeSummary = withBudget(newerAddSummary, 12_000);
  const fetchMock = vi
    .fn()
    .mockImplementationOnce(() => {
      putStarted.resolve();
      return putResponse.promise;
    })
    .mockImplementationOnce(() => {
      listStarted.resolve();
      return listResponse.promise;
    })
    .mockResolvedValueOnce(jsonResponse(authoritativeSummary));
  vi.stubGlobal("fetch", fetchMock);
  const controller = createPeriodController(initialSummary, summaryRevision);

  controller.budget.draft = "12000";
  controller.saveBudget();
  try {
    await settled(putStarted.promise);
    expect(fetchMock).toHaveBeenCalledOnce();
    const newerMutation = summaryRevision.beginMutation(period.id);
    summaryRevision.publish(newerAddSummary, controller.setSummary);
    summaryRevision.completeMutation(period.id, newerMutation);
    putResponse.resolve(jsonResponse(stalePutSummary));
    await settled(listStarted.promise);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(controller.summary).toEqual(newerAddSummary);
    expect(controller.budget.saving).toBe(true);
  } finally {
    putResponse.resolve(jsonResponse(stalePutSummary));
    listResponse.resolve(
      jsonResponse({ periods: [{ ...period, budgetYen: 12_000 }] }),
    );
    await settled(executions[0]);
  }
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(controller.summary).toEqual(authoritativeSummary);
  expect(controller.budget.saving).toBe(false);
});

it("keeps newer daily amounts with the same total when a stale budget PUT cannot reconcile", async () => {
  const putStarted = Promise.withResolvers<void>();
  const putResponse = Promise.withResolvers<Response>();
  const summaryRevision = createPeriodSummaryRevision();
  const initial = createSummary(20, 80);
  const newer = createSummary(30, 70);
  const controller = createPeriodController(initial, summaryRevision);
  const fetchMock = vi
    .fn()
    .mockImplementationOnce(() => {
      putStarted.resolve();
      return putResponse.promise;
    })
    .mockImplementation(async () => jsonResponse({}, 503));
  vi.stubGlobal("fetch", fetchMock);

  controller.budget.draft = "12000";
  controller.saveBudget();
  try {
    await settled(putStarted.promise);
    summaryRevision.publish(newer, controller.setSummary);
  } finally {
    putResponse.resolve(jsonResponse(withBudget(initial, 12_000)));
    await settled(executions[0]);
  }

  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(controller.summary).toEqual(newer);
  expect(controller.budget.dirty).toBe(true);
  expect(controller.budget.success).toBe(false);
});

it.each(["queued", "changed summary", "newer warning"] as const)(
  "synchronizes an accepted budget PUT only for the matching request snapshot (%s)",
  async (scenario) => {
    const sync = createDayEntrySyncState(() => period.id);
    const revision = createPeriodSummaryRevision(sync.captureSummarySync);
    const initial = createSummary(300);
    const controller = createPeriodController(initial, revision);
    const released = Promise.withResolvers<void>();
    const started = Promise.withResolvers<void>();
    const response = Promise.withResolvers<Response>();
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init?: RequestInit) => {
        if (init?.method === "PUT") {
          started.resolve();
          return response.promise;
        }
        return Promise.resolve(jsonResponse({}, 503));
      }),
    );

    const blocker =
      scenario === "queued"
        ? Effect.runPromise(
            revision.withMutationSlot(
              period.id,
              "add",
              Effect.promise(() => released.promise),
            ),
          )
        : undefined;
    if (!blocker) sync.markPending(period.id);
    controller.budget.draft = "12000";
    controller.saveBudget();
    if (blocker) {
      sync.markPending(period.id);
      revision.publish(initial, controller.setSummary);
      released.resolve();
      await settled(blocker);
    }
    await settled(started.promise);
    if (scenario === "changed summary") {
      revision.publish(
        { ...initial, todayRecommendedYen: 600 },
        controller.setSummary,
      );
    } else if (scenario === "newer warning") {
      sync.markPending(period.id);
    }
    const updated = withBudget(initial, 12_000);
    response.resolve(jsonResponse(updated));
    await settled(executions[0]);
    expect(controller.summary).toEqual(updated);
    expect(sync.pending).toBe(scenario !== "queued");
  },
);

it("keeps a later period PUT authoritative over an older add response", async () => {
  const addResponse = Promise.withResolvers<Response>();
  const putResponse = Promise.withResolvers<Response>();
  const addStarted = Promise.withResolvers<void>();
  const putStarted = Promise.withResolvers<void>();
  const initialSummary = createSummary(0);
  const oldAddSummary = createSummary(2_000);
  const updatedSummary = withBudget(oldAddSummary, 12_000);
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const request = `${init?.method ?? "GET"} ${url}`;
    if (request === `POST /api/periods/${period.id}/days/2026-07-12/add`) {
      addStarted.resolve();
      return addResponse.promise;
    }
    if (request === `PUT /api/periods/${period.id}`) {
      putStarted.resolve();
      return putResponse.promise;
    }
    if (
      ["GET /api/periods", `GET /api/periods/${period.id}`].includes(request)
    ) {
      return Promise.resolve(jsonResponse({ error: {} }, 503));
    }
    throw new Error(`Unexpected fetch: ${request}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  const summaryRevision = createPeriodSummaryRevision();
  const periodController = createPeriodController(
    initialSummary,
    summaryRevision,
  );
  const dayEntryController = createDayEntryControllerState(
    {
      getDayEntryEpoch: () => "d".repeat(32),
      getSelectedPeriodId: () => periodController.selectedPeriodId,
      getSummary: () => periodController.summary,
      historyController: createHistoryStub(),
      setSummary: periodController.setSummary,
    },
    summaryRevision,
  );

  dayEntryController.openDayEntry({ date: "2026-07-12" });
  dayEntryController.submitDayEntry({
    date: "2026-07-12",
    inputYen: 2_000,
    memo: "older add",
  });
  try {
    await settled(addStarted.promise);
    expect(fetchMock).toHaveBeenCalledOnce();
    periodController.budget.draft = "12000";
    periodController.saveBudget();
    expect(periodController.budget.saving).toBe(true);
    expect(executions).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledOnce();
    addResponse.resolve(jsonResponse(oldAddSummary));
    await settled(putStarted.promise);
  } finally {
    addResponse.resolve(jsonResponse(oldAddSummary));
    putResponse.resolve(jsonResponse(updatedSummary));
    await settled(Promise.all(executions));
  }
  expect(periodController.budget.saving).toBe(false);

  expect(periodController.summary).toEqual(updatedSummary);
  expect(periodController.budget.serverError).toBe("保存に失敗しました。");
  expect(periodController.createError).toBeNull();
});

it("does not let add reconciliation overwrite a newer period update", async () => {
  const staleAddRefresh = Promise.withResolvers<Response>();
  const staleRefreshStarted = Promise.withResolvers<void>();
  const summaryRevision = createPeriodSummaryRevision();
  const initialSummary = createSummary(0);
  const addedSummary = createSummary(2_000);
  const updatedSummary = withBudget(addedSummary, 12_000);
  let periodGetCount = 0;
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const request = `${init?.method ?? "GET"} ${url}`;
    if (request === `POST /api/periods/${period.id}/days/2026-07-12/add`) {
      return Promise.resolve(jsonResponse(addedSummary));
    }
    if (request === `PUT /api/periods/${period.id}`) {
      return Promise.resolve(jsonResponse(updatedSummary));
    }
    if (request === "GET /api/periods") {
      return Promise.resolve(
        jsonResponse({ periods: [{ ...period, budgetYen: 12_000 }] }),
      );
    }
    if (request === `GET /api/periods/${period.id}`) {
      periodGetCount += 1;
      if (periodGetCount === 1) staleRefreshStarted.resolve();
      return periodGetCount === 1
        ? staleAddRefresh.promise
        : Promise.resolve(jsonResponse(updatedSummary));
    }
    throw new Error(`Unexpected fetch: ${request}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  const periodController = createPeriodController(
    initialSummary,
    summaryRevision,
  );
  const dayEntryController = createDayEntryControllerState(
    {
      getDayEntryEpoch: () => "d".repeat(32),
      getSelectedPeriodId: () => periodController.selectedPeriodId,
      getSummary: () => periodController.summary,
      historyController: createHistoryStub(),
      setSummary: periodController.setSummary,
    },
    summaryRevision,
  );

  dayEntryController.openDayEntry({ date: "2026-07-12" });
  dayEntryController.submitDayEntry({
    date: "2026-07-12",
    inputYen: 2_000,
    memo: "add before period update",
  });
  try {
    await settled(staleRefreshStarted.promise);
    expect(periodGetCount).toBe(1);
    periodController.budget.draft = "12000";
    periodController.saveBudget();
    await settled(executions[1]);
    expect(periodController.summary).toEqual(updatedSummary);
  } finally {
    staleAddRefresh.resolve(jsonResponse(addedSummary));
    await settled(Promise.all(executions));
  }
  expect(periodController.budget.saving).toBe(false);
  expect(periodController.summary).toEqual(updatedSummary);
});
