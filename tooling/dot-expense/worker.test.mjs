import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "./worker.mjs";

const expense = {
  periodId: "予算",
  date: "2026-11-26",
  inputYen: 100,
  memo: " 昼食 ",
  idempotencyKey: `${"a".repeat(32)}.dot_${"b".repeat(32)}`,
};

async function dispatch(body, fetch) {
  const result = [];
  await worker.queue(
    {
      messages: [
        {
          body,
          ack: () => result.push("ack"),
          retry: () => result.push("retry"),
        },
      ],
    },
    { YOSAN_ORIGIN: "https://example.test", YOSAN: { fetch } },
  );
  return result;
}

test("sends only the existing add API with the original idempotency key", async (t) => {
  assert.deepEqual(Object.keys(worker), ["queue"]);
  const fetch = t.mock.fn(() => new Response(null, { status: 204 }));
  assert.deepEqual(await dispatch(expense, fetch), ["ack"]);
  assert.equal(fetch.mock.callCount(), 1);
  const [request] = fetch.mock.calls[0].arguments;
  assert.equal(request.method, "POST");
  assert.equal(request.redirect, "manual");
  assert.equal(
    new URL(request.url).pathname,
    "/api/periods/%E4%BA%88%E7%AE%97/days/2026-11-26/add",
  );
  assert.equal(request.headers.get("origin"), "https://example.test");
  assert.equal(request.headers.get("idempotency-key"), expense.idempotencyKey);
  assert.deepEqual(await request.json(), { inputYen: 100, memo: "昼食" });
});

test("applies the memo limit after trimming whitespace", async () => {
  const memo = "あ".repeat(500);
  const sent = [];
  const result = await dispatch(
    { ...expense, memo: ` ${memo}　` },
    async (request) => {
      sent.push(await request.json());
      return new Response(null, { status: 204 });
    },
  );
  assert.deepEqual(result, ["ack"]);
  assert.deepEqual(sent, [{ inputYen: 100, memo }]);
});

test("rejects operation overrides, invalid paths, and invalid amounts before the API", async () => {
  for (const extra of [
    { action: "delete" },
    { method: "DELETE" },
    { path: "/api/periods" },
    { periodId: ".." },
    { periodId: " \t " },
    { periodId: "\uD800" },
    { date: "2026-11-26/overwrite" },
    { inputYen: -1 },
    { inputYen: 1.5 },
    { memo: 123 },
    { memo: "x".repeat(501) },
    { idempotencyKey: "arbitrary" },
  ]) {
    let calls = 0;
    assert.deepEqual(
      await dispatch({ ...expense, ...extra }, () => {
        calls++;
      }),
      ["ack"],
    );
    assert.equal(calls, 0);
  }
});

test("retries transient delivery failures and does not follow a redirect", async () => {
  for (const [status, expected] of [
    [302, "ack"],
    [400, "ack"],
    [409, "ack"],
    [412, "ack"],
    [429, "retry"],
    [503, "retry"],
  ]) {
    assert.deepEqual(
      await dispatch(expense, () => new Response(null, { status })),
      [expected],
    );
  }
  assert.deepEqual(
    await dispatch(expense, () => {
      throw Error("offline");
    }),
    ["retry"],
  );
});
