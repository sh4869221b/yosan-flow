import assert from "node:assert/strict";
import { test } from "node:test";
import { periodApi } from "./period-api.ts";

const period = {
  id: "first",
  startDate: "2026-06-21",
  endDate: "2026-07-20",
  budgetYen: 120_000,
};
const neighbor = {
  id: "second",
  startDate: "2026-07-21",
  endDate: "2026-08-19",
  budgetYen: 90_000,
};

test("a budget change preserves a concurrent range and a range change preserves a concurrent budget", async (t) => {
  const api = await periodApi(t);
  await api.create(period);
  const startDate = period.startDate;
  const endDate = "2026-07-21";
  await api.put(period.id, { startDate, endDate, budgetYen: period.budgetYen });
  await api.put(period.id, { budgetYen: 150_000 });
  await api.assertPeriods({ ...period, endDate, budgetYen: 150_000 });
  await api.put(period.id, { startDate, endDate, budgetYen: 160_000 });
  await api.put(period.id, { startDate, endDate: "2026-07-22" });
  await api.assertPeriods({
    ...period,
    endDate: "2026-07-22",
    budgetYen: 160_000,
  });
});

test("a budget or start-only change keeps an explicitly linked successor in place", async (t) => {
  const api = await periodApi(t);
  await api.create(period);
  await api.create({ ...neighbor, predecessorPeriodId: period.id });
  const budgetYen = 121_000;
  await api.put(period.id, { budgetYen });
  await api.assertPeriods({ ...period, budgetYen }, neighbor);
  const startDate = "2026-06-22";
  await api.put(period.id, { startDate, endDate: period.endDate });
  await api.assertPeriods({ ...period, startDate, budgetYen }, neighbor);
});

for (const [name, endDate, newEnd, others] of [
  ["shortening an unlinked pair", period.endDate, "2026-07-19", [neighbor]],
  ["extending within a gap", "2026-07-18", "2026-07-19", [neighbor]],
  ["extending without a successor", period.endDate, "2026-07-21", []],
] as const) {
  test(name + " changes only the selected range", async (t) => {
    const api = await periodApi(t);
    await api.create({ ...period, endDate });
    for (const other of others) await api.create(other);
    await api.put(period.id, { startDate: period.startDate, endDate: newEnd });
    await api.assertPeriods({ ...period, endDate: newEnd }, ...others);
  });
}

test("shrinking a period cannot orphan a day, history or receipt", async (t) => {
  const api = await periodApi(t);
  await api.create(period);
  await api.add("/first/days/2026-07-20", 500);
  const before = await api.snapshot();
  const { error } = await api.put(
    period.id,
    { startDate: period.startDate, endDate: "2026-07-19" },
    400,
  );
  assert.partialDeepStrictEqual(error, {
    code: "PERIOD_HAS_OUT_OF_RANGE_ENTRIES",
  });
  assert.deepEqual(await api.snapshot(), before);
  await api.assertPeriods(period);
});

test("an invalid initial range writes nothing and corrected initial and additional periods are readable", async (t) => {
  const api = await periodApi(t);
  const initial = {
    id: "p-hydrated-initial",
    startDate: "2026-09-01",
    endDate: "2026-09-30",
    budgetYen: 130_000,
  };
  const before = await api.snapshot();
  await api.request("POST", "", { ...initial, startDate: "2026-09-" }, 400);
  assert.deepEqual(await api.snapshot(), before);
  await api.assertPeriods();
  await api.create(initial);
  await api.assertPeriods(initial);
  const calendar = {
    id: "p-hydrated-calendar",
    startDate: "2026-01-20",
    endDate: "2026-02-10",
    budgetYen: 120_000,
  };
  const additional = {
    id: "p-hydrated-next",
    startDate: "2026-02-11",
    endDate: "2026-03-10",
    budgetYen: 90_000,
  };
  await api.create(calendar);
  await api.create({ ...additional, predecessorPeriodId: calendar.id });
  await api.assertPeriods(initial, calendar, additional);
});
