import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { TestContext } from "node:test";
import { startWorker } from "./local-worker.ts";

type Period = {
  id: string;
  startDate: string;
  endDate: string;
  budgetYen: number;
  predecessorPeriodId?: string;
};

export async function periodApi(
  t: TestContext,
  options?: { resetToken?: string },
) {
  const { server, url } = await startWorker(t, options);
  const { DB: db } = await server.getWorker().getEnv<{ DB: D1Database }>();

  function send(
    method: string,
    path: string,
    body?: unknown,
    headers?: Record<string, string>,
  ) {
    return server.fetch("/api/periods" + path, {
      method,
      headers: {
        origin: url.origin,
        "content-type": "application/json",
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  async function request(
    method: string,
    path: string,
    body?: unknown,
    status = 200,
    headers?: Record<string, string>,
  ) {
    const response = await send(method, path, body, headers);
    const text = await response.text();
    assert.equal(
      response.status,
      status,
      method + " " + path + " returned " + response.status + " " + text,
    );
    const result: unknown = JSON.parse(text);
    assert.ok(result && typeof result === "object" && !Array.isArray(result));
    return result as Record<string, unknown>;
  }

  const list = await server.fetch("/api/periods");
  assert.equal(list.status, 200);
  assert.equal(list.headers.get("content-type"), "application/json");
  assert.equal(list.headers.get("cache-control"), "no-store");
  const initial = await list.json();
  assert.ok(initial && typeof initial === "object" && "periods" in initial);
  assert.deepEqual(initial.periods, []);
  const epoch = list.headers.get("day-entry-epoch");
  assert.ok(epoch);
  assert.match(epoch, /^[0-9a-f]{32}$/);

  async function create(period: Period) {
    const saved = await request("POST", "", period, 201);
    assert.equal(saved.id, period.id);
  }

  // Compare the actual rows, including versions and retry receipts, on rejection.
  async function snapshot() {
    const rows = await db.batch<Record<string, unknown>>([
      db.prepare("SELECT * FROM budget_periods ORDER BY id"),
      db.prepare("SELECT * FROM daily_totals ORDER BY budget_period_id, date"),
      db.prepare("SELECT * FROM daily_operation_histories_v2 ORDER BY rowid"),
      db.prepare("SELECT * FROM day_entry_receipts_v2 ORDER BY key"),
    ]);
    const [periods, totals, histories, receipts] = rows.map(
      (row) => row.results,
    );
    return { periods, totals, histories, receipts };
  }

  async function assertPeriods(...expected: Period[]) {
    const { periods } = await request("GET", "");
    const stored = (await snapshot()).periods;
    assert.ok(Array.isArray(periods));
    assert.equal(periods.length, expected.length);
    assert.equal(stored.length, expected.length);
    for (const { id, startDate, endDate, budgetYen } of expected) {
      const fields = { startDate, endDate, budgetYen, status: "active" };
      assert.partialDeepStrictEqual(
        periods.find((row) => row.id === id),
        { id, ...fields },
      );
      assert.partialDeepStrictEqual(await request("GET", "/" + id), {
        periodId: id,
        ...fields,
      });
      assert.partialDeepStrictEqual(
        stored.find((row) => row.id === id),
        {
          id,
          start_date: startDate,
          end_date: endDate,
          budget_yen: budgetYen,
          status: "active",
        },
      );
    }
  }

  return {
    assertPeriods,
    server,
    send,
    db,
    epoch,
    create,
    snapshot,
    request,
    get: (path: string) => request("GET", path),
    put: (id: string, body: unknown, status?: number) =>
      request("PUT", "/" + id, body, status),
    add: (
      path: string,
      inputYen: number,
      key = epoch + "." + randomUUID(),
      status?: number,
    ) =>
      request("POST", path + "/add", { inputYen }, status, {
        "idempotency-key": key,
      }),
  };
}
