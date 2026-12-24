import { describe, expect, it } from "vitest";
import { runApiEffect } from "#lib/server/effect/runtime.ts";
import { createFixture } from "./periods-fixture";
import { callRoute } from "./route-event-fixture";

describe("period API validation", () => {
  it("returns errors for invalid or missing history mutations", async () => {
    const fixture = createFixture();
    await runApiEffect(
      fixture.services.createPeriod({
        id: "p-history-errors",
        startDate: "2026-04-20",
        endDate: "2026-05-19",
        budgetYen: 100000,
      }),
    );

    const invalidAmountResponse = await callRoute(fixture.mutateHistory.PATCH, {
      params: {
        periodId: "p-history-errors",
        date: "2026-04-20",
        historyId: "missing-history",
      },
      request: new Request(
        "http://localhost/api/periods/p-history-errors/days/2026-04-20/history/missing-history",
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ inputYen: -1 }),
        },
      ),
    });
    expect(invalidAmountResponse.status).toBe(400);

    const missingResponse = await callRoute(fixture.mutateHistory.DELETE, {
      params: {
        periodId: "p-history-errors",
        date: "2026-04-20",
        historyId: "missing-history",
      },
      request: new Request(
        "http://localhost/api/periods/p-history-errors/days/2026-04-20/history/missing-history",
        { method: "DELETE" },
      ),
    });
    expect(missingResponse.status).toBe(404);
    await expect(missingResponse.json()).resolves.toMatchObject({
      error: { code: "HISTORY_NOT_FOUND" },
    });
  });

  it("returns 404 when updating a missing period", async () => {
    const fixture = createFixture();

    const response = await callRoute(fixture.updatePeriod, {
      params: { periodId: "missing-period" },
      request: new Request("http://localhost/api/periods/missing-period", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          startDate: "2026-04-20",
          endDate: "2026-05-19",
          budgetYen: 100000,
        }),
      }),
    });

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "PERIOD_NOT_FOUND" },
    });
  });

  it("returns 400 for overlap / continuity validation errors", async () => {
    const fixture = createFixture();
    await runApiEffect(
      fixture.services.createPeriod({
        id: "p-a",
        startDate: "2026-04-20",
        endDate: "2026-05-19",
        budgetYen: 100000,
      }),
    );
    await runApiEffect(
      fixture.services.createPeriod({
        id: "p-b",
        startDate: "2026-05-20",
        endDate: "2026-06-19",
        budgetYen: 100000,
        predecessorPeriodId: "p-a",
      }),
    );

    const overlapResponse = await callRoute(fixture.createPeriod, {
      params: {},
      request: new Request("http://localhost/api/periods", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: "p-overlap",
          startDate: "2026-05-01",
          endDate: "2026-05-25",
          budgetYen: 100000,
        }),
      }),
    });
    expect(overlapResponse.status).toBe(400);
    await expect(overlapResponse.json()).resolves.toMatchObject({
      error: { code: "PERIOD_OVERLAP" },
    });

    const shortening = {
      startDate: "2026-04-20",
      endDate: "2026-05-18",
      budgetYen: 100000,
    };
    const putPeriod = (periodId: string, body: object) =>
      callRoute(fixture.updatePeriod, {
        params: { periodId },
        request: new Request(`http://localhost/api/periods/${periodId}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
      });
    const preview = await putPeriod("p-a", shortening);
    expect(preview.status).toBe(409);
    const previewBody = (await preview.json()) as {
      proposal: unknown;
      error: { code: string };
    };
    expect(previewBody.error.code).toBe(
      "PERIOD_BOUNDARY_CONFIRMATION_REQUIRED",
    );
    const confirmed = await putPeriod("p-a", {
      ...shortening,
      confirmation: previewBody.proposal,
    });
    expect(confirmed.status).toBe(200);
    await expect(confirmed.json()).resolves.toMatchObject({
      periodId: "p-a",
      endDate: "2026-05-18",
    });

    const continuityResponse = await putPeriod("p-b", {
      startDate: "2026-05-20",
      endDate: "2026-06-19",
      budgetYen: 100000,
    });
    expect(continuityResponse.status).toBe(400);
    await expect(continuityResponse.json()).resolves.toMatchObject({
      error: { code: "PERIOD_CONTINUITY_VIOLATION" },
    });
  });

  it("rejects shrinking a period when entries would fall outside the new range", async () => {
    const fixture = createFixture();
    await runApiEffect(
      fixture.services.createPeriod({
        id: "p-shrink",
        startDate: "2026-04-20",
        endDate: "2026-05-19",
        budgetYen: 100000,
      }),
    );

    const addResponse = await callRoute(fixture.addDay, {
      params: { periodId: "p-shrink", date: "2026-05-19" },
      request: new Request(
        "http://localhost/api/periods/p-shrink/days/2026-05-19/add",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ inputYen: 500 }),
        },
      ),
    });
    expect(addResponse.status).toBe(200);

    const response = await callRoute(fixture.updatePeriod, {
      params: { periodId: "p-shrink" },
      request: new Request("http://localhost/api/periods/p-shrink", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          startDate: "2026-04-20",
          endDate: "2026-05-18",
          budgetYen: 100000,
        }),
      }),
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "PERIOD_HAS_OUT_OF_RANGE_ENTRIES" },
    });
  });
});
