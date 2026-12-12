import type { APIRequestContext, Locator, Page } from "@playwright/test";

const DEFAULT_HOST = "127.0.0.1";
const DEFAULT_PORT = 4173;
const E2E_RESET_TOKEN = "local-e2e-reset-token";

const baseUrl = `http://${DEFAULT_HOST}:${DEFAULT_PORT}`;

export function getBaseUrl(): string {
  return baseUrl;
}

export async function waitForDashboardReady(page: Page): Promise<void> {
  // Check hydration on the next frame instead of backing off between assertions.
  await page.waitForFunction(
    () => document.querySelector("main")?.getAttribute("aria-busy") === "false",
    undefined,
    { timeout: 5_000 },
  );
}

// Geometry assertions must observe the resting surface, including after a
// resize starts a different responsive entry animation. No fixed delay is needed.
export async function waitForSurfaceAnimations(
  surface: Locator,
): Promise<void> {
  await surface.evaluate(async (element) => {
    await Promise.all(
      element.getAnimations().map((animation) => animation.finished),
    );
  });
}

export function getCurrentJstDate(): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(new Date());
  const year = parts.find((part) => part.type === "year")?.value ?? "2026";
  const month = parts.find((part) => part.type === "month")?.value ?? "04";
  const day = parts.find((part) => part.type === "day")?.value ?? "20";
  return `${year}-${month}-${day}`;
}

export function addDays(date: string, days: number): string {
  const dateValue = Date.parse(`${date}T00:00:00.000Z`);
  return new Date(dateValue + days * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

export async function resetTestData(request: APIRequestContext): Promise<void> {
  const response = await request.post(`${baseUrl}/api/__test/reset`, {
    headers: {
      "content-type": "application/json",
      "x-yosan-flow-e2e-reset-token": E2E_RESET_TOKEN,
    },
  });
  if (!response.ok()) {
    throw new Error(`Failed to reset test data: ${response.status()}`);
  }
  const body = (await response.json()) as {
    after: {
      budgetPeriods: number;
      dailyOperationHistories: number;
      dailyTotals: number;
    };
    before: {
      budgetPeriods: number;
      dailyOperationHistories: number;
      dailyTotals: number;
    };
    completedAt: string;
    ok: boolean;
    startedAt: string;
  };
  if (
    !body.ok ||
    Object.values(body.after).some((rowCount) => rowCount !== 0)
  ) {
    throw new Error(`Failed to clear test data: ${JSON.stringify(body)}`);
  }
  console.info(
    JSON.stringify({
      after: body.after,
      before: body.before,
      completedAt: body.completedAt,
      event: "e2e-database-reset",
      jstDate: getCurrentJstDate(),
      startedAt: body.startedAt,
    }),
  );
}

export async function fetchPeriodSummary(
  request: APIRequestContext,
  periodId: string,
) {
  const response = await request.get(
    `${baseUrl}/api/periods/${encodeURIComponent(periodId)}`,
  );
  if (!response.ok()) {
    throw new Error(
      `Failed to fetch period summary for ${periodId}: ${response.status()}`,
    );
  }
  return (await response.json()) as {
    periodId: string;
    dailyRows: Array<{ date: string; label: "today" | "planned" }>;
  };
}
