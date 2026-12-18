import { bindings, defineConfig } from "cf/config";
import { databases } from "./scripts/cloudflare-databases.ts";

export default defineConfig(({ mode }) => {
  const remote = mode === "preview" || mode === "production";
  const target = remote || mode === "e2e" ? mode : "local";
  const resetToken = mode === "e2e" && process.env.YOSAN_FLOW_E2E_RESET_TOKEN;
  return {
    worker: {
      name: target === "production" ? "yosan-flow" : databases[target].name,
      compatibilityDate: "2026-04-18",
      compatibilityFlags: ["nodejs_compat"],
      workersDev: false,
      previewUrls: false,
      env: {
        DB: bindings.d1(databases[target]),
        ...(resetToken && {
          YOSAN_FLOW_E2E_RESET_TOKEN: bindings.text(resetToken),
        }),
        ASSETS: bindings.assets(),
      },
      ...(remote && {
        domains: [
          target === "preview"
            ? "yosan-preview.sh4869221b.work"
            : "yosan.sh4869221b.work",
        ],
        observability: {
          enabled: true,
          headSamplingRate: 1,
          logs: {
            enabled: true,
            headSamplingRate: 1,
            invocationLogs: true,
            persist: true,
          },
          traces: { enabled: true, headSamplingRate: 1, persist: true },
        },
      }),
    },
  };
});
