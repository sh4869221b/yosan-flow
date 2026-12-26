import { expect, test } from "@playwright/test";
import {
  configureDashboardDayEntryE2E,
  openDayEntryAndWaitForHistory,
  saveDayEntrySuccessfully,
  seedCurrentPeriod,
} from "./dashboard-day-entry-helpers";
import { seedPeriod } from "./helpers/db";
import {
  holdResponse,
  waitForResponse,
} from "./period-operation-state-helpers";
import { addDays, getBaseUrl, getCurrentJstDate } from "./dashboard-shared";

configureDashboardDayEntryE2E();

test("keeps history edits after stale summary and history responses", async ({
  page,
  request,
}) => {
  const { periodId, todayDate } = await seedCurrentPeriod(request);
  const baseUrl = getBaseUrl();
  const summaryPath = `/api/periods/${encodeURIComponent(periodId)}`;
  const historyPath = `${summaryPath}/days/${encodeURIComponent(todayDate)}/history`;
  const summaryUrl = new URL(summaryPath, baseUrl).href;
  const historyUrl = new URL(historyPath, baseUrl).href;

  await page.goto(`${baseUrl}/?periodId=${encodeURIComponent(periodId)}`);
  const modal = await openDayEntryAndWaitForHistory({
    page,
    periodId,
    date: todayDate,
  });
  const staleSummary = await holdResponse(page, summaryUrl, "GET");

  await modal.getByLabel("追加する支出額 (円)").fill("2000");
  await modal.getByLabel("メモ").fill("mutation race");
  await saveDayEntrySuccessfully({
    page,
    modal,
    periodId,
    date: todayDate,
    responseAssertionContext: "stale summary setup",
  });
  expect((await staleSummary.arrived).ok()).toBe(true);

  const reopenedHistoryResponse = waitForResponse(page, historyUrl, "GET");
  await page.getByTestId(`calendar-day-${todayDate}`).click();
  await expect(modal).toBeVisible();
  expect((await reopenedHistoryResponse).ok()).toBe(true);
  const historyRow = modal.locator("li").filter({ hasText: "mutation race" });
  await expect(historyRow).toBeVisible();
  await historyRow.getByRole("button", { name: "編集" }).click();
  let editingRow = modal.locator("li.editing");
  await editingRow.getByLabel("入力額 (円)").fill("1000");
  await editingRow.getByRole("button", { name: "保存", exact: true }).click();
  const used = page
    .getByTestId(`calendar-day-${todayDate}`)
    .getByTestId(`used-${todayDate}`);
  await expect(used).toHaveText("1000 円");

  const staleHistory = await holdResponse(page, historyUrl, "GET");
  const staleSummaryDelivered = waitForResponse(page, summaryUrl, "GET");
  staleSummary.release();
  const oldSummary = await staleSummaryDelivered;
  expect(await oldSummary.finished()).toBeNull();
  expect(await oldSummary.json()).toMatchObject({
    dailyRows: expect.arrayContaining([
      expect.objectContaining({ date: todayDate, usedYen: 2000 }),
    ]),
  });
  expect((await staleHistory.arrived).ok()).toBe(true);
  await expect(used).toHaveText("1000 円");
  await expect(historyRow).toContainText("入力 1000 円");

  await historyRow.getByRole("button", { name: "編集" }).click();
  editingRow = modal.locator("li.editing");
  await editingRow.getByLabel("入力額 (円)").fill("500");
  await editingRow.getByRole("button", { name: "保存", exact: true }).click();
  await expect(used).toHaveText("500 円");

  const staleHistoryDelivered = waitForResponse(page, historyUrl, "GET");
  staleHistory.release();
  const oldHistory = await staleHistoryDelivered;
  expect(await oldHistory.finished()).toBeNull();
  expect(await oldHistory.json()).toMatchObject({
    histories: [
      expect.objectContaining({ inputYen: 1000, memo: "mutation race" }),
    ],
  });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
  );
  await expect(used).toHaveText("500 円");
  await expect(historyRow).toContainText("入力 500 円");
  await expect(historyRow).not.toContainText("入力 1000 円");
});

test("keeps a new period history load after an old period edit settles", async ({
  page,
  request,
}) => {
  const { periodId: currentPeriodId, todayDate } =
    await seedCurrentPeriod(request);
  const baseUrl = getBaseUrl();
  const futureStartDate = addDays(getCurrentJstDate(), 30);
  const futurePeriodId = `p-${futureStartDate}`;
  await seedPeriod(request, getBaseUrl(), {
    periodId: futurePeriodId,
    startDate: futureStartDate,
    endDate: addDays(futureStartDate, 29),
    budgetYen: 90_000,
  });

  await page.goto(
    `${baseUrl}/?periodId=${encodeURIComponent(currentPeriodId)}`,
  );
  const modal = await openDayEntryAndWaitForHistory({
    page,
    periodId: currentPeriodId,
    date: todayDate,
  });
  await modal.getByLabel("追加する支出額 (円)").fill("2000");
  await modal.getByLabel("メモ").fill("period A edit");
  await saveDayEntrySuccessfully({
    page,
    modal,
    periodId: currentPeriodId,
    date: todayDate,
  });

  const currentHistoryPath = `/api/periods/${encodeURIComponent(currentPeriodId)}/days/${encodeURIComponent(todayDate)}/history`;
  const currentHistoryUrl = new URL(currentHistoryPath, baseUrl).href;
  const currentHistoryResponse = waitForResponse(
    page,
    currentHistoryUrl,
    "GET",
  );
  await page.getByTestId(`calendar-day-${todayDate}`).click();
  expect((await currentHistoryResponse).ok()).toBe(true);
  const historyRow = modal.locator("li").filter({ hasText: "period A edit" });
  await expect(historyRow).toBeVisible();
  await historyRow.getByRole("button", { name: "編集" }).click();
  const editingRow = modal.locator("li.editing");
  await editingRow.getByLabel("入力額 (円)").fill("1000");

  const oldMutationCaptured = Promise.withResolvers<void>();
  const oldMutationReleased = Promise.withResolvers<void>();
  const oldMutationPath = `/api/periods/${encodeURIComponent(currentPeriodId)}/days/${encodeURIComponent(todayDate)}/history/`;
  const oldMutationBaseUrl = new URL(oldMutationPath, baseUrl).href;
  let oldMutationUrl: string | null = null;
  await page.route(`${oldMutationBaseUrl}*`, async (route) => {
    if (route.request().method() !== "PATCH") {
      await route.continue();
      return;
    }
    oldMutationUrl = route.request().url();
    const response = await route.fetch();
    oldMutationCaptured.resolve();
    await oldMutationReleased.promise;
    await route.fulfill({ response });
  });
  await editingRow.getByRole("button", { name: "保存", exact: true }).click();
  await oldMutationCaptured.promise;

  const futureHistoryPath = `/api/periods/${encodeURIComponent(futurePeriodId)}/days/${encodeURIComponent(futureStartDate)}/history`;
  const futureHistoryUrl = new URL(futureHistoryPath, baseUrl).href;
  const futureHistory = await holdResponse(page, futureHistoryUrl, "GET");
  await page.getByTestId("period-select").selectOption(futurePeriodId);
  await expect(page.getByTestId("period-id")).toContainText(futurePeriodId);
  await page.getByTestId(`calendar-day-${futureStartDate}`).click();
  expect((await futureHistory.arrived).ok()).toBe(true);

  const oldMutationDelivered = page.waitForResponse(
    (response) =>
      response.request().method() === "PATCH" &&
      oldMutationUrl != null &&
      response.url() === oldMutationUrl,
  );
  oldMutationReleased.resolve();
  expect((await oldMutationDelivered).ok()).toBe(true);
  await expect(page.getByTestId("period-id")).toContainText(futurePeriodId);

  const futureHistoryDelivered = waitForResponse(page, futureHistoryUrl, "GET");
  futureHistory.release();
  expect((await futureHistoryDelivered).ok()).toBe(true);
  await expect(modal).toContainText(`対象日: ${futureStartDate}`);
  await expect(modal.getByText("履歴を読み込み中...")).toBeHidden();
  await expect(modal.getByText("履歴はまだありません。")).toBeVisible();
});
