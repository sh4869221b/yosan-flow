import {
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";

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

export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}

export async function expectResponsiveSheet(
  page: Page,
  sheet: Locator,
): Promise<void> {
  for (const width of [375, 760, 761, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await waitForSurfaceAnimations(sheet);
    const bounds = await sheet.boundingBox();
    if (!bounds) throw new Error("Missing sheet");
    if (width <= 760) {
      expect(bounds.x).toBeCloseTo(0, 0);
      expect(bounds.width).toBeCloseTo(width, 0);
      expect(bounds.y + bounds.height).toBeCloseTo(844, 0);
    } else {
      expect(bounds.x + bounds.width / 2).toBeCloseTo(width / 2, 0);
      expect(bounds.y + bounds.height / 2).toBeCloseTo(422, 0);
    }
  }

  await page.setViewportSize({ width: 320, height: 568 });
  await waitForSurfaceAnimations(sheet);
  expect(
    await sheet.evaluate(
      (element) => element.scrollHeight > element.clientHeight,
    ),
  ).toBe(true);
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        document.body.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(
    await sheet.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true);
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
  const body = await response.json();
  if (
    body?.ok !== true ||
    body.after?.budgetPeriods !== 0 ||
    body.after.dailyOperationHistories !== 0 ||
    body.after.dailyTotals !== 0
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
