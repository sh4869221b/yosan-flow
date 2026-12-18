import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "yosan-flow-pr",
    entrypoint: "./parent.js",
    compatibilityDate: "2026-04-18",
    compatibilityFlags: ["nodejs_compat"],
    workersDev: false,
    previewUrls: true,
  },
});
