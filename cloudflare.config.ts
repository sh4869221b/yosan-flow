import { bindings, defineConfig } from "cf/config";

const databases = {
  e2e: {
    name: "yosan-flow-e2e",
    id: "00000000-0000-4000-8000-000000000000",
  },
  local: {
    name: "yosan-flow-local",
    id: "00000000-0000-0000-0000-000000000000",
  },
  preview: {
    name: "yosan-flow-preview",
    id: "cfcff0f4-f8e1-4e25-b8ef-af2e11ca0df3",
  },
  production: {
    name: "yosan-flow-prod",
    id: "243d7022-5343-40d4-82dc-cef427eba406",
  },
};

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
