import { defineConfig } from "@playwright/test";
import { e2eEnvironment } from "./scripts/e2e-build.ts";

const host = "127.0.0.1";
const port = 4173;
const xdgConfigHome = `${process.cwd()}/.tmp-xdg-config`;
const persistDir = `${process.cwd()}/.tmp-wrangler-state`;
const e2eEnv = Object.entries(e2eEnvironment())
  .map(([key, value]) => `${key}=${value}`)
  .join(" ");
const prebuilt = process.env.YOSAN_FLOW_E2E_PREBUILT === "1";
const build = prebuilt
  ? `"${process.execPath}" scripts/e2e-build.ts verify`
  : `"${process.execPath}" scripts/e2e-timing.ts start && ${e2eEnv} pnpm build`;

export default defineConfig({
  globalSetup: "./scripts/e2e-timing.ts",
  testDir: "./tests/e2e",
  forbidOnly: Boolean(process.env.CI),
  fullyParallel: false,
  workers: 1,
  reporter: [
    ["list"],
    ["json", { outputFile: "test-results/results.json" }],
    ["html", { outputFolder: "playwright-report", open: "never" }],
  ],
  use: {
    // Motion and responsive sheet tests explicitly exercise animated surfaces.
    reducedMotion: "reduce",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    // Run the long-lived Wrangler server directly so Playwright can terminate it cleanly.
    command: [
      "bash -c '",
      `rm -rf "${persistDir}" "${xdgConfigHome}"${prebuilt ? "" : " .tmp-e2e-timing.json"}`,
      ` && mkdir -p "${persistDir}" "${xdgConfigHome}/.wrangler/logs"`,
      ` && ${build}`,
      ` && ${e2eEnv} pnpm wrangler d1 migrations apply DB --local --persist-to "${persistDir}"`,
      ` && exec env ${e2eEnv} ./node_modules/.bin/wrangler dev --local --persist-to "${persistDir}" --config wrangler.jsonc --ip ${host} --port ${port} --var YOSAN_FLOW_E2E_RESET_TOKEN:local-e2e-reset-token`,
      "'",
    ].join(""),
    reuseExistingServer: false,
    timeout: 120_000,
    url: `http://${host}:${port}/`,
  },
});
