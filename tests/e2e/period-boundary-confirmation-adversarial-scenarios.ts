import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import {
  getBaseUrl,
  resetTestData,
  waitForDashboardReady,
} from "./dashboard-shared";
import { seedPeriod } from "./helpers/db";
import {
  applyRange,
  observeBoundaryWrites,
  proposeNextBoundary,
  assertExactDialog,
  assertSelectedBoundary,
  gotoTarget,
  proposeBoundaryChange,
  readPeriod,
  seedBoundaryPair,
  successor,
  target,
  updatePeriod,
} from "./period-boundary-confirmation-helpers";

test.describe("stale confirmation, no-dialog cases, and double submit", () => {
  test("rejects a stale confirmation through the real public API", async ({
    page,
    request,
  }, testInfo) => {
    await seedBoundaryPair(request);
    await gotoTarget(page);
    await proposeBoundaryChange(page);
    await assertExactDialog(page);

    const successorUpdate = await updatePeriod(request, successor.periodId, {
      startDate: successor.startDate,
      endDate: successor.endDate,
      budgetYen: 91_000,
    });
    expect(successorUpdate.status).toBe(200);
    const conflictResponse = page.waitForResponse(
      (response) =>
        response.request().method() === "PUT" &&
        response.url().endsWith(`/api/periods/${target.periodId}`),
    );
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "変更する" })
      .click();
    const conflict = await conflictResponse;
    expect(conflict.status()).toBe(409);
    await expect(page.locator("#range-confirmation-feedback")).toContainText(
      "もう一度編集してください。",
    );
    await expect(page.getByTestId("current-period-range-start")).toBeFocused();
    await expect(page.getByTestId("current-period-range-end")).toHaveValue(
      target.endDate,
    );
    await proposeBoundaryChange(page);
    await assertExactDialog(page);
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "キャンセル" })
      .click();
    const targetState = await readPeriod(request, target.periodId);
    const successorState = await readPeriod(request, successor.periodId);
    expect(targetState).toMatchObject(target);
    expect(successorState).toMatchObject({
      periodId: successor.periodId,
      startDate: successor.startDate,
      endDate: successor.endDate,
      budgetYen: 91_000,
    });
    await writeFile(
      testInfo.outputPath("stale-api.json"),
      `${JSON.stringify({ target: targetState, successor: successorState }, null, 2)}\n`,
    );
  });

  for (const scenario of [
    {
      name: "start-only",
      range: { startDate: "2026-06-22", endDate: target.endDate },
      status: 200,
    },
  ] as const) {
    test(`keeps ${scenario.name} off the confirmation dialog`, async ({
      page,
      request,
    }) => {
      await seedBoundaryPair(request);
      await gotoTarget(page);
      const responsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === "PUT" &&
          response.url().endsWith(`/api/periods/${target.periodId}`),
      );
      await applyRange(page, scenario.range);
      expect((await responsePromise).status()).toBe(scenario.status);
      await expect(page.getByRole("alertdialog")).toHaveCount(0);
    });
  }

  test("shortens an unlinked adjacent period without moving its neighbor", async ({
    page,
    request,
  }) => {
    await seedPeriod(request, getBaseUrl(), target);
    await seedPeriod(request, getBaseUrl(), {
      periodId: successor.periodId,
      startDate: successor.startDate,
      endDate: successor.endDate,
      budgetYen: successor.budgetYen,
    });
    await gotoTarget(page);
    const response = page.waitForResponse(
      (response) =>
        response.request().method() === "PUT" &&
        response.url() === `${getBaseUrl()}/api/periods/${target.periodId}`,
    );
    await applyRange(page, { endDate: "2026-07-19" });
    expect((await response).status()).toBe(200);
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await assertSelectedBoundary(page, target.periodId, "2026-07-19");
  });

  test("keeps budget-only, non-overlap extension, and no-successor updates off the dialog", async ({
    page,
    request,
  }) => {
    await seedBoundaryPair(request);
    await gotoTarget(page);
    await page.getByText("期間の日付や予算を変更する").click();
    await page.getByLabel("期間予算 (円)").fill("121000");
    await page.getByRole("button", { name: "予算を保存" }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(page.getByTestId("budget-value")).toContainText("121,000");

    await resetTestData(request);
    await seedPeriod(request, getBaseUrl(), {
      ...target,
      endDate: "2026-07-18",
    });
    await seedPeriod(request, getBaseUrl(), {
      periodId: "independent-later-period",
      startDate: "2026-07-21",
      endDate: successor.endDate,
      budgetYen: successor.budgetYen,
    });
    await gotoTarget(page);
    await applyRange(page, { endDate: "2026-07-19" });
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(page.getByText("期間: 2026-06-21 - 2026-07-19")).toBeVisible();

    await resetTestData(request);
    await seedPeriod(request, getBaseUrl(), target);
    await gotoTarget(page);
    await applyRange(page, { endDate: "2026-07-21" });
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(page.getByText("期間: 2026-06-21 - 2026-07-21")).toBeVisible();
  });

  for (const scenario of [
    {
      name: "invalid derived successor range",
      options: { successorEndDate: "2026-07-21" },
      message: "開始日と終了日の範囲が不正です。",
    },
    {
      name: "displaced successor daily data",
      options: { successorDailyYen: 500 },
      message:
        "期間外に出る日次データが存在するため、この変更は適用できません。",
    },
  ] as const) {
    test(`rejects ${scenario.name} without writes`, async ({
      page,
      request,
    }) => {
      await seedBoundaryPair(request, scenario.options);
      await gotoTarget(page);
      const { writes, proposal } = observeBoundaryWrites(page);
      const responsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === "PUT" &&
          response.url().endsWith(`/api/periods/${target.periodId}`),
      );
      await proposeBoundaryChange(page);
      const response = await responsePromise;
      expect(response.status()).toBe(400);
      await expect(page.getByRole("alertdialog")).toHaveCount(0);
      await expect(page.getByRole("alert")).toContainText(scenario.message);
      expect(writes).toEqual([proposal]);
      await expect(
        page.getByText("期間: 2026-06-21 - 2026-07-20"),
      ).toBeVisible();
    });
  }
});

test("cancels and escapes a next-period proposal without confirming", async ({
  page,
  request,
}) => {
  await seedBoundaryPair(request);
  await page.goto(`${getBaseUrl()}/?periodId=${successor.periodId}`);
  await waitForDashboardReady(page);
  const { writes, proposal } = observeBoundaryWrites(page, successor.periodId);
  await applyRange(page, { startDate: "2026-07-20" });
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "キャンセル" })
    .click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await applyRange(page, { startDate: "2026-07-20" });
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(writes).toEqual([proposal, proposal]);
  await assertSelectedBoundary(page, successor.periodId);
});

test("rejects a stale previous period while editing the next period", async ({
  page,
  request,
}) => {
  await proposeNextBoundary(page, request);
  expect(
    (
      await updatePeriod(request, target.periodId, {
        ...target,
        budgetYen: 121000,
      })
    ).status,
  ).toBe(200);
  const response = page.waitForResponse(
    (response) =>
      response.request().method() === "PUT" &&
      response.url() === `${getBaseUrl()}/api/periods/${successor.periodId}`,
  );
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "変更する" })
    .click();
  expect((await response).status()).toBe(409);
  await expect(page.locator("#range-confirmation-feedback")).toContainText(
    "もう一度編集してください。",
  );
  await assertSelectedBoundary(page, successor.periodId);
  await expect(page.getByTestId("current-period-range-start")).toHaveValue(
    successor.startDate,
  );
  await applyRange(page, { startDate: "2026-07-20" });
  await expect(page.getByRole("alertdialog")).toBeVisible();
});
