import { afterEach, expect, test, vi } from "vitest";
import config from "../../cloudflare.config.ts";

afterEach(() => vi.unstubAllEnvs());

test("only the isolated E2E build receives the reset token", () => {
  vi.stubEnv("YOSAN_FLOW_E2E_RESET_TOKEN", "local-e2e-reset-token");
  const { worker } = config({ mode: "e2e", isPreview: false });
  expect(worker.env).toHaveProperty("YOSAN_FLOW_E2E_RESET_TOKEN");
  for (const mode of ["development", "local-build", "preview", "production"]) {
    const other = config({ mode, isPreview: false }).worker;
    expect(other.env).not.toHaveProperty("YOSAN_FLOW_E2E_RESET_TOKEN");
    expect(other.env.DB.id).not.toBe(worker.env.DB.id);
  }
});

test.each([
  ["development", "yosan-flow-local", "yosan-flow-local", undefined],
  ["local-build", "yosan-flow-local", "yosan-flow-local", undefined],
  [
    "preview",
    "yosan-flow-preview",
    "yosan-flow-preview",
    "yosan-preview.sh4869221b.work",
  ],
  ["production", "yosan-flow", "yosan-flow-prod", "yosan.sh4869221b.work"],
] as const)(
  "%s targets the intended Worker and D1",
  (mode, name, database, domain) => {
    const { worker } = config({ mode, isPreview: false });
    expect(worker.name).toBe(name);
    expect(worker.env.DB).toMatchObject({ type: "d1", name: database });
    expect(worker.domains).toEqual(domain ? [domain] : undefined);
    expect(worker.workersDev).toBe(false);
    expect(worker.previewUrls).toBe(false);
  },
);
