import { defineConfig } from "@playwright/test";
import config from "./cloudflare.config.ts";
import { e2eEnvironment } from "./scripts/e2e-build.ts";

const host = "127.0.0.1";
const port = 4173;
const { worker } = config({ mode: "e2e", isPreview: false });
const xdgConfigHome = `${process.cwd()}/.tmp-xdg-config`;
const persistDir = `${process.cwd()}/.tmp-wrangler-state`;
const e2eEnv = Object.entries(e2eEnvironment())
  .map(([key, value]) => `${key}=${value}`)
  .join(" ");
const prebuilt = process.env.YOSAN_FLOW_E2E_PREBUILT === "1";
const build = prebuilt
  ? `"${process.execPath}" scripts/e2e-build.ts verify`
  : `"${process.execPath}" scripts/e2e-timing.ts start && ${e2eEnv} pnpm build:e2e`;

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
    // Keep actions, source and the failure screenshot on the first Actions run.
    // Local runs and workflow reruns also record DOM, network and filmstrip history.
    trace:
      process.env.GITHUB_ACTIONS === "true" &&
      process.env.GITHUB_RUN_ATTEMPT === "1"
        ? { mode: "retain-on-failure", snapshots: false, screenshots: false }
        : "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    // Run the long-lived Vite server directly so Playwright can terminate it cleanly.
    command: [
      "bash -c '",
      `rm -rf "${persistDir}" "${xdgConfigHome}"${prebuilt ? "" : " .tmp-e2e-timing.json"}`,
      ` && mkdir -p "${persistDir}" "${xdgConfigHome}/.wrangler/logs"`,
      ` && ${build}`,
      ` && ${e2eEnv} pnpm exec cf d1 migrations apply ${worker.env.DB.id} --mode e2e --local --persist-to "${persistDir}"`,
      ` && exec env ${e2eEnv} ./node_modules/.bin/vite preview --mode e2e --host ${host} --port ${port} --strictPort`,
      "'",
    ].join(""),
    reuseExistingServer: false,
    timeout: 120_000,
    url: `http://${host}:${port}/`,
  },
});
