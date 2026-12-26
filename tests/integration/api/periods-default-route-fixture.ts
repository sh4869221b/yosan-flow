import { cloudflareRuntime } from "../../helpers/cloudflare-runtime";
import { expect } from "vitest";
import type { D1Database } from "#lib/server/db/d1-types.ts";
import { POST as periodsPostDefaultRoute } from "../../../src/routes/api/periods/+server";
import { callRoute } from "./route-event-fixture";

type CreatePeriodBody = {
  id: string;
  startDate: string;
  endDate: string;
  budgetYen: number;
  predecessorPeriodId?: string | null;
};

export async function createPeriod(
  db: D1Database,
  body: CreatePeriodBody,
): Promise<void> {
  cloudflareRuntime.env = { DB: db };
  const response = await callRoute(periodsPostDefaultRoute, {
    params: {},
    request: new Request("http://localhost/api/periods", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  expect(response.status).toBe(201);
}
