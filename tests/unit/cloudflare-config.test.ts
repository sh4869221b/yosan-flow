import { expect, test } from "vitest";
import { unstable_readConfig } from "wrangler";
import config from "../../cloudflare.config.ts";

test.each(["development", "local-build", "preview", "production"])(
  "%s uses the same Worker and database as Wrangler migrations",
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
