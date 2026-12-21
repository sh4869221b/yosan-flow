import assert from "node:assert/strict";
import { test } from "node:test";
import { startWorker } from "../../tests/worker/local-worker.ts";

test("the single Preview module serves the dashboard, D1 and assets", async (t) => {
  const { server, url } = await startWorker(t);
  const page = await server.fetch("/");
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<main class="dashboard-page"/);
  const response = await server.fetch("/api/periods");
  assert.deepEqual((await response.json()).periods, []);
  const icon = await server.fetch("/favicon.png");
  assert.equal(icon.headers.get("content-type"), "image/png");
  assert.equal(
    (
      await server.fetch("/api/__test/reset", {
        method: "POST",
        headers: { origin: url.origin, "content-type": "application/json" },
      })
    ).status,
    404,
  );
});
