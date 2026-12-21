import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { periodApi } from "./period-api.ts";

test("framework CSRF and reset authorization guard every table in a migrated D1", async (t) => {
  const resetToken = randomUUID();
  const api = await periodApi(t, { resetToken });
  const day = "2026-07-12";
  await api.create({
    id: "seed",
    startDate: day,
    endDate: day,
    budgetYen: 500,
  });
  await api.add("/seed/days/" + day, 300);
  const before = await api.snapshot();
  assert.deepEqual(
    Object.values(before).map((rows) => rows.length),
    [1, 1, 1, 1],
  );

  const reset = (headers: Record<string, string>) =>
    api.server.fetch("/api/__test/reset", { method: "POST", headers });
  const crossSite = await reset({ origin: "https://untrusted.example" });
  assert.equal(crossSite.status, 403);
  assert.match(
    await crossSite.text(),
    /Cross-site POST form submissions are forbidden/,
  );
  const json = { "content-type": "application/json" };
  const token = "x-yosan-flow-e2e-reset-token";
  for (const headers of [json, { ...json, [token]: "wrong-token" }]) {
    const denied = await reset(headers);
    assert.equal(denied.status, 403);
    assert.deepEqual(await denied.json(), {
      error: { code: "FORBIDDEN", message: "Forbidden" },
    });
  }
  assert.deepEqual(await api.snapshot(), before);

  const accepted = await reset({ ...json, [token]: resetToken });
  assert.equal(accepted.status, 200);
  assert.partialDeepStrictEqual(await accepted.json(), {
    ok: true,
    before: { budgetPeriods: 1, dailyOperationHistories: 1, dailyTotals: 1 },
    after: { budgetPeriods: 0, dailyOperationHistories: 0, dailyTotals: 0 },
  });
  assert.deepEqual(await api.snapshot(), {
    periods: [],
    totals: [],
    histories: [],
    receipts: [],
  });
});
