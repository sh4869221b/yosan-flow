import { createTestServer } from "@cloudflare/test-server";
import { readFileSync } from "node:fs";
import type { TestContext } from "node:test";
import { resolve } from "node:path";

// Each invocation boots the actual single-module build in its own workerd.
// No persisted storage, remote bindings or application credentials.
export async function startWorker(
  t: TestContext,
  { resetToken }: { resetToken?: string } = {},
) {
  const server = createTestServer({
    remoteBindings: false,
    containers: false,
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
            ...(resetToken && {
              YOSAN_FLOW_E2E_RESET_TOKEN: { type: "text", value: resetToken },
            }),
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
  return { server, url };
}
