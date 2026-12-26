import { expect, test } from "@playwright/test";
import {
  clickSaveAndWaitForDayEntryAddResponse,
  configureDashboardDayEntryE2E,
  openDayEntryAndWaitForHistory,
  saveDayEntrySuccessfully,
  seedCurrentPeriod,
} from "./dashboard-day-entry-helpers";
import { addDays, getBaseUrl } from "./dashboard-shared";
import { postDayAdd } from "./helpers/db";
import { waitForResponse } from "./period-operation-state-helpers";

configureDashboardDayEntryE2E();

test("refreshes a reopened same-day modal after the pending save completes", async ({
  page,
  request,
}) => {
  const { periodId, todayDate } = await seedCurrentPeriod(request);
  const addPath = `/api/periods/${encodeURIComponent(periodId)}/days/${encodeURIComponent(todayDate)}/add`;
  const addUrl = new URL(addPath, getBaseUrl()).href;
  const historyPath = `/api/periods/${encodeURIComponent(periodId)}/days/${encodeURIComponent(todayDate)}/history`;
  const historyUrl = new URL(historyPath, getBaseUrl()).href;
  const saveIntercepted = Promise.withResolvers<void>();
  const saveReleased = Promise.withResolvers<void>();

  await page.route(`**${addPath}`, async (route) => {
    if (
      route.request().method() !== "POST" ||
      route.request().url() !== addUrl
    ) {
      await route.continue();
      return;
    }
    saveIntercepted.resolve();
    await saveReleased.promise;
    await route.continue();
  });
  await page.goto(`${getBaseUrl()}/?periodId=${encodeURIComponent(periodId)}`);
  const modal = await openDayEntryAndWaitForHistory({
    page,
    periodId,
    date: todayDate,
  });
  await modal.getByLabel("追加する支出額 (円)").fill("2000");
  await modal.getByLabel("メモ").fill("pending save");
  await modal.getByRole("button", { name: "支出を追加" }).click();
  await saveIntercepted.promise;

  await expect(modal).toBeVisible();
  await expect(modal.getByRole("button", { name: "追加中..." })).toBeDisabled();
  const addResponse = waitForResponse(page, addUrl, "POST");
  const savedHistoryResponse = waitForResponse(page, historyUrl, "GET");
  saveReleased.resolve();
  expect((await addResponse).ok()).toBe(true);
  await expect(modal).toBeHidden();
  expect((await savedHistoryResponse).ok()).toBe(true);

  const reopenedHistoryResponse = waitForResponse(page, historyUrl, "GET");
  await page.getByTestId(`calendar-day-${todayDate}`).click();
  await expect(modal).toBeVisible();
  await expect(modal).toContainText(`対象日: ${todayDate}`);
  expect((await reopenedHistoryResponse).ok()).toBe(true);
  await expect(modal.getByText("履歴を読み込み中...")).toBeHidden();
  await expect(modal.getByText("pending save")).toBeVisible();
  await expect(modal.getByLabel("追加する支出額 (円)")).toHaveValue("");
  await expect(modal.getByLabel("メモ")).toHaveValue("");
  await expect(modal).toBeVisible();
});

test("refreshes the selected day's preview without moving focus or reloading the old history", async ({
  page,
  request,
}) => {
  const { periodId, todayDate } = await seedCurrentPeriod(request);
  const secondDate = addDays(todayDate, 1);
  const summaryUrl = `${getBaseUrl()}/api/periods/${encodeURIComponent(periodId)}`;
  const oldHistoryUrl = `${summaryUrl}/days/${encodeURIComponent(todayDate)}/history`;
  const summaryIntercepted = Promise.withResolvers<void>();
  const summaryReleased = Promise.withResolvers<void>();
  let oldHistoryRequests = 0;

  await page.goto(`${getBaseUrl()}/?periodId=${encodeURIComponent(periodId)}`);
  const modal = await openDayEntryAndWaitForHistory({
    page,
    periodId,
    date: todayDate,
  });
  await page.route(summaryUrl, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    summaryIntercepted.resolve();
    await summaryReleased.promise;
    await route.continue();
  });
  await page.route(oldHistoryUrl, async (route) => {
    if (route.request().method() === "GET") oldHistoryRequests += 1;
    await route.continue();
  });

  await modal.getByLabel("追加する支出額 (円)").fill("2000");
  const saveResponse = await clickSaveAndWaitForDayEntryAddResponse({
    page,
    modal,
    periodId,
    date: todayDate,
  });
  expect(saveResponse.ok()).toBe(true);
  await expect(modal).toBeHidden();
  await summaryIntercepted.promise;

  const amount = modal.getByLabel("追加する支出額 (円)");
  try {
    await openDayEntryAndWaitForHistory({ page, periodId, date: secondDate });
    await amount.fill("5");
    await expect(modal).toContainText(
      "現在 0 円 ＋ 今回の追加 5 円 ＝ 日計 5 円",
    );
    const added = await postDayAdd(
      request,
      `${summaryUrl}/days/${secondDate}/add`,
      {
        data: { inputYen: 50 },
      },
    );
    expect(added.status()).toBe(200);
  } finally {
    summaryReleased.resolve();
  }
  await expect(modal).toContainText(
    "現在 50 円 ＋ 今回の追加 5 円 ＝ 日計 55 円",
  );
  await expect(amount).toHaveValue("5");
  await expect(amount).toBeFocused();
  await expect(
    page
      .getByTestId(`calendar-day-${todayDate}`)
      .getByTestId(`used-${todayDate}`),
  ).toHaveText("2000 円");

  expect(oldHistoryRequests).toBe(0);
  await expect(modal).toContainText(`対象日: ${secondDate}`);
});

test("keeps a newer day-entry modal open when an older save finishes", async ({
  page,
  request,
}) => {
  // Given: the first modal has finished its initial history load, and only the
  // history refresh caused by saving will be held behind the barrier.
  const { periodId, todayDate } = await seedCurrentPeriod(request);
  const secondDate = addDays(todayDate, 1);
  const historyUrl = `/api/periods/${encodeURIComponent(periodId)}/days/${encodeURIComponent(todayDate)}/history`;

  await page.goto(`${getBaseUrl()}/?periodId=${encodeURIComponent(periodId)}`);
  const modal = await openDayEntryAndWaitForHistory({
    page,
    periodId,
    date: todayDate,
  });

  let intercepted = 0;
  let released = 0;
  const historyIntercepted = Promise.withResolvers<void>();
  const historyReleased = Promise.withResolvers<void>();

  await page.route(`**${historyUrl}`, async (route) => {
    intercepted += 1;
    historyIntercepted.resolve();
    await historyReleased.promise;
    await route.continue();
    released += 1;
  });

  // When: the old save reaches its held history refresh, then the user opens a
  // newer modal session before that old refresh is allowed to complete.
  await modal.getByLabel("追加する支出額 (円)").fill("2000");
  const response = await clickSaveAndWaitForDayEntryAddResponse({
    page,
    modal,
    periodId,
    date: todayDate,
  });
  expect(response.ok()).toBe(true);
  await expect(modal).toBeHidden();
  await expect(
    page
      .getByTestId(`calendar-day-${todayDate}`)
      .getByTestId(`used-${todayDate}`),
  ).toHaveText("2000 円");
  await historyIntercepted.promise;
  expect(intercepted).toBe(1);
  expect(released).toBe(0);

  await page.getByTestId(`calendar-day-${secondDate}`).click();
  await expect(modal).toBeVisible();
  await expect(modal).toContainText(`対象日: ${secondDate}`);
  await expect(modal.getByRole("button", { name: "支出を追加" })).toBeEnabled();
  await modal.getByLabel("追加する支出額 (円)").fill("3000");
  await modal.getByLabel("メモ").fill("newer session");
  await saveDayEntrySuccessfully({
    page,
    modal,
    periodId,
    date: secondDate,
    responseAssertionContext: "newer modal session",
  });
  await expect(
    page
      .getByTestId(`calendar-day-${secondDate}`)
      .getByTestId(`used-${secondDate}`),
  ).toHaveText("3000 円");

  // Then: releasing the older save must not overwrite the completed newer save.
  historyReleased.resolve();
  await expect.poll(() => released).toBe(1);
  await expect(modal).toBeHidden();
  await page.getByTestId(`calendar-day-${secondDate}`).click();
  await expect(modal).toBeVisible();
  await expect(modal).toContainText(`対象日: ${secondDate}`);
  await expect(modal.getByText("newer session")).toBeVisible();
  expect(intercepted).toBe(1);
  expect(released).toBe(1);
});
