import { expect, it } from "vitest";
import { createFixture } from "./periods-fixture";
import { callRoute } from "./route-event-fixture";

it.each([".", ".."])("rejects creation of period %s", async (id) => {
  const fixture = createFixture();
  const create = await callRoute(fixture.createPeriod, {
    params: {},
    request: new Request("http://localhost/api/periods", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id,
        startDate: "2026-04-20",
        endDate: "2026-05-19",
        budgetYen: 1000,
      }),
    }),
  });
  expect(create.status).toBe(400);
  expect(await create.json()).toMatchObject({
    error: { code: "INVALID_PERIOD_ID" },
  });
});
