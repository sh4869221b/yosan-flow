import { afterEach, expect, test, vi } from "vitest";
import { unstable_readConfig } from "wrangler";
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

test.each(["development", "local-build", "preview", "production"])(
  "%s uses the same Worker and database as the Wrangler fallback",
  (mode) => {
    const env = mode === "preview" || mode === "production" ? mode : undefined;
    const wrangler = unstable_readConfig({ config: "wrangler.jsonc", env });
    const { worker } = config({ mode, isPreview: false });
    const [db] = wrangler.d1_databases;
    expect(worker.name).toBe(wrangler.name);
    expect(worker.env.DB).toMatchObject({
      type: "d1",
      id: db.database_id,
      name: db.database_name,
    });
    expect(worker.domains).toEqual(
      wrangler.routes?.map((route) =>
        typeof route === "string" ? route : route.pattern,
      ),
    );
    expect(worker.workersDev).toBe(false);
    expect(worker.previewUrls).toBe(false);
  },
);
