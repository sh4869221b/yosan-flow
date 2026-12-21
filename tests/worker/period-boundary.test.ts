import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { periodApi } from "./period-api.ts";

const previous = {
  id: "boundary-target",
  startDate: "2026-06-21",
  endDate: "2026-07-20",
  budgetYen: 120_000,
};
const next = {
  id: "boundary-successor",
  startDate: "2026-07-21",
  endDate: "2026-08-19",
  budgetYen: 90_000,
};
const later = { startDate: previous.startDate, endDate: "2026-07-21" };
const earlier = { startDate: "2026-07-20", endDate: next.endDate };
const conflict = {
  error: {
    code: "PERIOD_UPDATE_CONFLICT",
    message: "確認後に予算期間が変更されたため、もう一度操作してください。",
  },
};

async function linked(t: TestContext, successor = next) {
  const api = await periodApi(t);
  await api.create(previous);
  await api.create({ ...successor, predecessorPeriodId: previous.id });
  return api;
}

async function propose(
  api: Awaited<ReturnType<typeof periodApi>>,
  edited: typeof previous,
  range: typeof later,
) {
  const before = await api.snapshot();
  const { error, proposal } = await api.put(edited.id, range, 409);
  assert.partialDeepStrictEqual(error, {
    code: "PERIOD_BOUNDARY_CONFIRMATION_REQUIRED",
  });
  assert.partialDeepStrictEqual(proposal, { editedPeriodId: edited.id });
  assert.deepEqual(await api.snapshot(), before);
  await api.assertPeriods(previous, next);
  return { ...range, confirmation: proposal };
}

for (const [edited, range, endDate, startDate] of [
  [previous, later, "2026-07-21", "2026-07-22"],
  [
    previous,
    { startDate: previous.startDate, endDate: "2026-07-19" },
    "2026-07-19",
    "2026-07-20",
  ],
  [next, earlier, "2026-07-19", "2026-07-20"],
] as const) {
  test(
    "confirming " +
      edited.id +
      " moves both sides to " +
      startDate +
      " exactly once",
    async (t) => {
      const api = await linked(t);
      const command = await propose(api, edited, range);
      assert.equal((await api.put(edited.id, command)).periodId, edited.id);
      await api.assertPeriods({ ...previous, endDate }, { ...next, startDate });
      const committed = await api.snapshot();
      assert.deepEqual(await api.put(edited.id, command, 409), conflict);
      assert.deepEqual(await api.snapshot(), committed);
    },
  );
}

for (const [edited, range, other, budgetYen] of [
  [previous, later, next, 91_000],
  [next, earlier, previous, 121_000],
] as const) {
  test(
    "a stale confirmation preserves the intervening change to " + other.id,
    async (t) => {
      const api = await linked(t);
      const command = await propose(api, edited, range);
      await api.put(other.id, {
        startDate: other.startDate,
        endDate: other.endDate,
        budgetYen,
      });
      const before = await api.snapshot();
      assert.deepEqual(await api.put(edited.id, command, 409), conflict);
      assert.deepEqual(await api.snapshot(), before);
      await api.assertPeriods(edited, { ...other, budgetYen });
    },
  );
}

test("opposing confirmations have one winner and never split the pair", async (t) => {
  const api = await linked(t);
  const forward = await propose(api, previous, later);
  const backward = await propose(api, next, earlier);
  const responses = await Promise.all([
    api.send("PUT", "/" + previous.id, forward),
    api.send("PUT", "/" + next.id, backward),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  const winner = responses.findIndex((r) => r.ok);
  assert.deepEqual(await responses[1 - winner].json(), conflict);
  assert.partialDeepStrictEqual(await responses[winner].json(), {
    periodId: winner === 0 ? previous.id : next.id,
  });
  await api.assertPeriods(
    { ...previous, endDate: winner === 0 ? "2026-07-21" : "2026-07-19" },
    { ...next, startDate: winner === 0 ? "2026-07-22" : "2026-07-20" },
  );
});

for (const scenario of [
  {
    successor: { ...next, endDate: next.startDate },
    code: "INVALID_PERIOD_RANGE",
    message: "開始日と終了日の範囲が不正です。",
  },
  {
    successor: next,
    spend: 500,
    code: "PERIOD_HAS_OUT_OF_RANGE_ENTRIES",
    message: "期間外に出る日次データが存在するため、この変更は適用できません。",
  },
]) {
  test(
    scenario.code +
      " leaves the linked pair, daily data and receipts untouched",
    async (t) => {
      const api = await linked(t, scenario.successor);
      if (scenario.spend)
        await api.add(
          "/" + next.id + "/days/" + next.startDate,
          scenario.spend,
        );
      const before = await api.snapshot();
      assert.deepEqual(await api.put(previous.id, later, 400), {
        error: { code: scenario.code, message: scenario.message },
      });
      assert.deepEqual(await api.snapshot(), before);
      await api.assertPeriods(previous, scenario.successor);
    },
  );
}
