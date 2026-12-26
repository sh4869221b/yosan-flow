import { expect, test } from "@playwright/test";
import { getBaseUrl } from "./dashboard-shared";
import { holdResponse, listUrl } from "./period-operation-state-helpers";
import {
  proposeNextBoundary,
  observeBoundaryWrites,
  gotoTarget,
  proposeBoundaryChange,
  assertSelectedBoundary,
  seedBoundaryPair,
  successor,
  target,
  updatePeriod,
} from "./period-boundary-confirmation-helpers";

test("clears the spending warning after the confirmed boundary PUT even when summary GET fails", async ({
  page,
  request,
}) => {
  await seedBoundaryPair(request);
  await gotoTarget(page);
  const summaryUrl = `${getBaseUrl()}/api/periods/${target.periodId}`;
  await page.route(
    `${summaryUrl}/days/${target.startDate}/add`,
    async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      expect((await route.fetch()).status()).toBe(200);
      await route.fulfill({ status: 204 });
    },
  );
  await page.route(summaryUrl, (route) =>
    route.request().method() === "GET"
      ? route.fulfill({ status: 503 })
      : route.continue(),
  );
  const waitForFailedSummary = () =>
    page.waitForResponse(
      (response) =>
        response.url() === summaryUrl &&
        response.request().method() === "GET" &&
        response.status() === 503,
    );

  const day = page.getByTestId(`calendar-day-${target.startDate}`);
  const used = day.getByTestId(`used-${target.startDate}`);
  await day.click();
  const modal = page.getByTestId("day-entry-modal");
  await modal.getByLabel("追加する支出額 (円)").fill("300");
  const failedAfterSave = waitForFailedSummary();
  await modal.getByRole("button", { name: "支出を追加" }).click();
  await failedAfterSave;
  await expect(modal).toBeHidden();
  const warning = page.getByTestId("day-entry-summary-unsynced");
  await expect(warning).toBeVisible();
  await expect(used).toHaveText("0 円");

  await proposeBoundaryChange(page);
  const confirmed = page.waitForResponse(
    (response) =>
      response.url() === summaryUrl &&
      response.request().method() === "PUT" &&
      response.request().postDataJSON().confirmation != null,
  );
  const failedAfterBoundary = waitForFailedSummary();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "変更する" })
    .click();
  expect((await confirmed).status()).toBe(200);
  await failedAfterBoundary;

  await expect(page.locator("#range-confirmation-feedback")).toContainText(
    "期間の保存は完了しています",
  );
  await expect(used).toHaveText("300 円");
  await expect(warning).toHaveCount(0);
});

for (const failingGet of ["list", "summary", "saved-list"] as const) {
  test(`recovers ${failingGet === "saved-list" ? "saved update" : "real conflict"} after ${failingGet} GET failure with GET-only retry`, async ({
    page,
    request,
  }) => {
    const saved = failingGet === "saved-list";
    await seedBoundaryPair(request);
    await gotoTarget(page);
    await page.getByText("期間の日付や予算を変更する").click();
    await page.getByLabel("期間予算 (円)").fill("123456");
    const { writes, proposal, confirmation } = observeBoundaryWrites(page);
    await proposeBoundaryChange(page);
    if (!saved)
      expect(
        (
          await updatePeriod(request, successor.periodId, {
            ...successor,
            budgetYen: 91000,
          })
        ).status,
      ).toBe(200);
    let failures = 0;
    const summaryUrl = `${listUrl}/${target.periodId}`;
    await page.route(
      failingGet === "summary" ? summaryUrl : listUrl,
      async (route) => {
        if (route.request().method() === "GET" && failures < 2) {
          failures++;
          await route.fulfill({
            status: 503,
            contentType: "application/json",
            body: JSON.stringify({
              error: { message: "最新情報を取得できませんでした。" },
            }),
          });
        } else await route.continue();
      },
    );
    const conflict = page.waitForResponse(
      (response) =>
        response.request().method() === "PUT" &&
        response.request().postDataJSON().confirmation != null &&
        response.url() === summaryUrl,
    );
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "変更する" })
      .click();
    expect((await conflict).status()).toBe(saved ? 200 : 409);
    const heading = page.locator("#range-confirmation-error-heading");
    const retry = page.getByRole("button", {
      name: "最新情報を再取得",
      exact: true,
    });
    await expect(heading).toBeFocused();
    if (saved)
      await expect(page.locator("#range-confirmation-feedback")).toContainText(
        "期間の保存は完了しています",
      );
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await page.keyboard.press("Tab");
    await expect(retry).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(heading).toBeFocused();
    expect(failures).toBe(2);
    await page.keyboard.press("Tab");
    await expect(retry).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(
      saved
        ? page.locator("#range-settings-heading")
        : page.getByTestId("current-period-range-start"),
    ).toBeFocused();
    await expect(page.getByTestId("current-period-range-end")).toHaveValue(
      saved ? "2026-07-21" : target.endDate,
    );
    await expect(page.getByLabel("期間予算 (円)")).toHaveValue("123456");
    await expect(page.locator("#range-confirmation-feedback")).toContainText(
      saved ? "期間を保存しました。" : "もう一度編集してください。",
    );
    expect(writes).toEqual([proposal, confirmation]);
    if (saved)
      await assertSelectedBoundary(
        page,
        target.periodId,
        "2026-07-21",
        "2026-07-22",
      );
    else await assertSelectedBoundary(page);
  });
}

test("blocks a boundary refresh until the pending budget save is reflected", async ({
  page,
  request,
}) => {
  await seedBoundaryPair(request);
  await gotoTarget(page);
  await proposeBoundaryChange(page);
  await page.route(
    listUrl,
    (route) =>
      route.request().method() === "GET"
        ? route.fulfill({ status: 503 })
        : route.continue(),
    { times: 1 },
  );
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "変更する" })
    .click();
  const retry = page.getByRole("button", {
    name: "最新情報を再取得",
    exact: true,
  });
  await expect(retry).toBeEnabled();

  const budget = await holdResponse(
    page,
    `${listUrl}/${target.periodId}`,
    "PUT",
  );
  try {
    await page.getByLabel("期間予算 (円)").fill("135000");
    await page.getByRole("button", { name: "予算を保存" }).click();
    expect((await budget.arrived).status()).toBe(200);
    await expect(retry).toBeDisabled();
  } finally {
    budget.release();
  }
  await expect(
    page.getByText("予算を保存しました。", { exact: true }),
  ).toBeVisible();
  await expect(retry).toBeEnabled();
  await retry.click();
  await expect(
    page.getByText("期間を保存しました。", { exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("budget-value")).toContainText("135,000");
});

test("recovers a saved next-period boundary with GET-only retry", async ({
  page,
  request,
}) => {
  const { writes, proposal, confirmation } = observeBoundaryWrites(
    page,
    successor.periodId,
  );
  await proposeNextBoundary(page, request);
  let failures = 0;
  await page.route(listUrl, async (route) => {
    if (route.request().method() === "GET" && failures++ === 0) {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          error: { message: "最新情報を取得できませんでした。" },
        }),
      });
    } else await route.continue();
  });
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "変更する" })
    .click();
  await expect(page.locator("#range-confirmation-feedback")).toContainText(
    "期間の保存は完了しています",
  );
  await page
    .getByRole("button", { name: "最新情報を再取得", exact: true })
    .click();
  await assertSelectedBoundary(
    page,
    successor.periodId,
    "2026-07-19",
    "2026-07-20",
  );
  await expect(page.getByTestId("current-period-range-start")).toHaveValue(
    "2026-07-20",
  );
  expect(writes).toEqual([proposal, confirmation]);
});
