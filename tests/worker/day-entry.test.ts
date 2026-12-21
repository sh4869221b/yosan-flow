import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { periodApi } from "./period-api.ts";

const period = {
  id: "entry",
  startDate: "2028-02-01",
  endDate: "2028-02-02",
  budgetYen: 500,
};
const day = "/entry/days/2028-02-01";
const history = day + "/history";

async function entries(t: TestContext) {
  const api = await periodApi(t);
  await api.create(period);
  return api;
}

async function assertDay(
  api: Awaited<ReturnType<typeof periodApi>>,
  usedYen: number,
  inputYen: number[],
) {
  const summary = await api.get("/entry");
  assert.ok(Array.isArray(summary.dailyRows));
  assert.partialDeepStrictEqual(summary.dailyRows[0], {
    date: period.startDate,
    usedYen,
    isRecorded: inputYen.length > 0,
  });
  const { histories } = await api.get(history);
  assert.ok(Array.isArray(histories));
  assert.deepEqual(
    histories.map((row) => row.inputYen),
    inputYen,
  );
  const stored = await api.snapshot();
  assert.deepEqual(
    stored.totals.map((row) => row.total_used_yen),
    inputYen.length ? [usedYen] : [],
  );
  assert.deepEqual(
    stored.histories.map((row) => row.input_yen),
    inputYen.toReversed(),
  );
  return histories;
}

test("a lost add response can be retried with a fallback key without a second charge", async (t) => {
  const api = await entries(t);
  const key = api.epoch + "." + "a".repeat(32);
  await api.add(day, 300, key);
  const committed = await api.snapshot();
  assert.deepEqual(
    committed.receipts.map((row) => row.key),
    [key],
  );
  await api.add(day, 300, key);
  assert.deepEqual(await api.snapshot(), committed);
  await assertDay(api, 300, [300]);
  const { error } = await api.add(day, 301, key, 409);
  assert.partialDeepStrictEqual(error, { code: "DAY_ENTRY_KEY_CONFLICT" });
  assert.deepEqual(await api.snapshot(), committed);
});

test("a saved amount survives reads and deleting the last history removes the daily total", async (t) => {
  const api = await entries(t);
  await api.add(day, 2000);
  const [first] = await assertDay(api, 2000, [2000]);
  await api.request("PATCH", history + "/" + first.id, {
    inputYen: 1000,
    memo: "edited",
  });
  await assertDay(api, 1000, [1000]);
  await api.add(day, 2000);
  const [second] = await assertDay(api, 3000, [2000, 1000]);
  await api.request("DELETE", history + "/" + first.id);
  await assertDay(api, 2000, [2000]);
  await api.request("DELETE", history + "/" + second.id);
  await assertDay(api, 0, []);
});

test("a zero-yen memo counts until its last history is deleted", async (t) => {
  const api = await entries(t);
  await api.request(
    "POST",
    day + "/add",
    { inputYen: 0, memo: "メモのみ" },
    200,
    { "idempotency-key": api.epoch + "." + "b".repeat(32) },
  );
  const [row] = await assertDay(api, 0, [0]);
  assert.equal(row.memo, "メモのみ");
  await api.request("DELETE", history + "/" + row.id);
  await assertDay(api, 0, []);
});

for (const unavailable of [true, false]) {
  test(
    "a budget PUT after a history edit commits with " +
      (unavailable ? "an unavailable" : "a normal") +
      " summary",
    async (t) => {
      const api = await entries(t);
      await api.add(day, 100);
      const [row] = await assertDay(api, 100, [100]);
      await api.request("PATCH", history + "/" + row.id, {
        inputYen: 111,
        memo: "",
      });
      await assertDay(api, 111, [111]);
      if (unavailable) {
        // Existing over-limit data cannot be inserted through the public API.
        await api.db
          .prepare(
            `INSERT INTO daily_totals
        (budget_period_id, date, year_month, total_used_yen, updated_at)
        VALUES ('entry', '2028-02-02', '2028-02', ?, '2028-02-02T00:00:00Z')`,
          )
          .bind(Number.MAX_SAFE_INTEGER)
          .run();
      }
      const body = await api.put(period.id, { budgetYen: 777 });
      assert.partialDeepStrictEqual(
        body,
        unavailable
          ? {
              period: { budgetYen: 777 },
              summary: null,
              summaryError: { code: "YEN_TOTAL_OUT_OF_RANGE" },
            }
          : { budgetYen: 777 },
      );
      const state = await api.snapshot();
      assert.equal(state.periods[0].budget_yen, 777);
      assert.equal(state.totals[0].total_used_yen, 111);
      assert.equal(state.histories[0].input_yen, 111);
    },
  );
}

test("independent migrated D1 bindings reject each other's save keys", async (t) => {
  const [first, second] = await Promise.all([entries(t), entries(t)]);
  assert.notEqual(first.epoch, second.epoch);
  const key = first.epoch + "." + "c".repeat(32);
  await first.add(day, 150, key);
  const before = await second.snapshot();
  const denied = await second.add(day, 300, key, 412);
  assert.partialDeepStrictEqual(denied, {
    error: { code: "DAY_ENTRY_EPOCH_REQUIRED" },
  });
  assert.deepEqual(await second.snapshot(), before);
  await second.add(day, 300);
  await assertDay(first, 150, [150]);
  await assertDay(second, 300, [300]);
});
