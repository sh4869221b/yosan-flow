import { createTestServer } from "@cloudflare/test-server";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

test("the single Preview module serves the dashboard, D1 and assets", async (t) => {
  const server = createTestServer({
    workers: [
      {
        miniflareConfig: {
          name: "yosan-flow-pr",
          compatibilityDate: "2026-04-18",
          compatibilityFlags: ["nodejs_compat"],
          manifest: {
            mainModule: "_worker.js",
            modules: {
              "_worker.js": {
                type: "esm",
                contents: readFileSync(".tmp-pr-worker.js", "utf8"),
              },
            },
          },
          env: {
            DB: { type: "d1", id: "pr-test" },
            ASSETS: { type: "assets" },
          },
          assets: {
            directory: resolve(".cloudflare/output/v1/workers/default/assets"),
            hasUserWorker: true,
          },
        },
      },
    ],
  });
  t.after(() => server.close());
  const { url } = await server.listen();
  await server.getWorker().applyD1Migrations("DB");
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
