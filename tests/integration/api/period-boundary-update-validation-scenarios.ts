import { describe, expect, it } from "vitest";
import { runApiEffect } from "#lib/server/effect/runtime.ts";
import {
  NOW,
  SUCCESSOR_ID,
  TARGET_ID,
  UNCHANGED_PERIODS,
  UPDATE_REQUEST,
  UPDATE_CONFLICT,
  addSuccessorEntry,
  createD1BoundaryHarness,
  gapSuccessorRows,
  multipleSuccessorRows,
  put,
  putRaw,
  readPeriods,
  seedLinkedPeriods,
  type PreviewBody,
} from "./period-boundary-update-fixture";
import { createFixture } from "./periods-fixture";

const INVALID_BODY = {
  error: { code: "INVALID_BODY", message: "リクエスト JSON が不正です。" },
} as const;

async function createLinkedPeriodPreview() {
  const fixture = createFixture(NOW);
  await seedLinkedPeriods(fixture);
  const preview: PreviewBody = await (
    await put(fixture, UPDATE_REQUEST)
  ).json();
  return { fixture, preview };
}

async function expectBoundaryConflict(
  fixture: ReturnType<typeof createFixture>,
  response: Response,
) {
  expect(response.status).toBe(409);
  await expect(response.json()).resolves.toEqual(UPDATE_CONFLICT);
  expect(await readPeriods(fixture)).toMatchObject(UNCHANGED_PERIODS);
}

describe("linked period boundary validation", () => {
  it.each([
    ["missing fields", { editedPeriodId: TARGET_ID }],
    ["invalid sides", { editedPeriodId: TARGET_ID, previous: {}, next: {} }],
    ["boolean-only", true],
  ])("rejects malformed confirmation: %s", async (_label, confirmation) => {
    const fixture = createFixture(NOW);
    await seedLinkedPeriods(fixture);

    const response = await put(fixture, { ...UPDATE_REQUEST, confirmation });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual(INVALID_BODY);
    expect(await readPeriods(fixture)).toMatchObject(UNCHANGED_PERIODS);
  });

  it("rejects obsolete side names", async () => {
    const { fixture, preview } = await createLinkedPeriodPreview();
    const response = await put(fixture, {
      ...UPDATE_REQUEST,
      confirmation: {
        editedPeriodId: TARGET_ID,
        target: preview.proposal.previous,
        successor: preview.proposal.next,
      },
    });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual(INVALID_BODY);
  });

  it("rejects invalid JSON as the existing INVALID_BODY response", async () => {
    const fixture = createFixture(NOW);
    await seedLinkedPeriods(fixture);

    const response = await putRaw(fixture, "{not-json");

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual(INVALID_BODY);
  });

  it.each(["null", "[]", "42", "false", '"text"'])(
    "rejects valid JSON with a non-object root (%s) before any write",
    async (body) => {
      const fixture = createFixture(NOW);
      await seedLinkedPeriods(fixture);
      const before = await readPeriods(fixture);
      const response = await putRaw(fixture, body);
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual(INVALID_BODY);
      expect(await readPeriods(fixture)).toEqual(before);
    },
  );

  it("rejects extra and tampered proposal fields without writing", async () => {
    const { fixture, preview } = await createLinkedPeriodPreview();

    const extraResponse = await put(fixture, {
      ...UPDATE_REQUEST,
      confirmation: { ...preview.proposal, extra: "drift" },
    });
    const tamperedResponse = await put(fixture, {
      ...UPDATE_REQUEST,
      confirmation: {
        ...preview.proposal,
        next: {
          ...preview.proposal.next,
          after: {
            ...preview.proposal.next.after,
            startDate: "2026-07-23",
          },
        },
      },
    });

    expect(extraResponse.status).toBe(400);
    await expect(extraResponse.json()).resolves.toEqual(INVALID_BODY);
    await expectBoundaryConflict(fixture, tamperedResponse);
  });

  it("never falls through to ordinary update when confirmation becomes ordinary", async () => {
    const { fixture, preview } = await createLinkedPeriodPreview();

    const response = await put(fixture, {
      ...UPDATE_REQUEST,
      endDate: "2026-07-20",
      confirmation: preview.proposal,
    });

    await expectBoundaryConflict(fixture, response);
  });

  it("rejects multiple successors and invalid derived ranges with exact errors", async () => {
    const multiple = createD1BoundaryHarness({
      periods: multipleSuccessorRows,
    });
    const invalidRange = createD1BoundaryHarness();

    const multipleResponse = await multiple.put(UPDATE_REQUEST);
    const invalidRangeResponse = await invalidRange.put({
      ...UPDATE_REQUEST,
      endDate: "2026-08-19",
    });

    expect(multipleResponse.status).toBe(409);
    await expect(multipleResponse.json()).resolves.toEqual({
      error: {
        code: "PERIOD_MULTIPLE_SUCCESSORS",
        message: "後続の予算期間が複数存在するため、変更できません。",
      },
    });
    expect(invalidRangeResponse.status).toBe(400);
    await expect(invalidRangeResponse.json()).resolves.toEqual({
      error: {
        code: "INVALID_PERIOD_RANGE",
        message: "開始日と終了日の範囲が不正です。",
      },
    });
  });

  it.each([
    [
      "missing predecessor",
      [multipleSuccessorRows[1]!],
      "PERIOD_PREDECESSOR_NOT_FOUND",
    ],
    [
      "multiple successors",
      multipleSuccessorRows,
      "PERIOD_MULTIPLE_SUCCESSORS",
    ],
    [
      "nonadjacent predecessor",
      [
        { ...multipleSuccessorRows[0]!, end_date: "2026-07-19" },
        multipleSuccessorRows[1]!,
      ],
      "PERIOD_CONTINUITY_VIOLATION",
    ],
  ])("rejects reverse edit with %s", async (_label, periods, code) => {
    const harness = createD1BoundaryHarness({ periods });
    const response = await harness.put(
      { startDate: "2026-07-20", endDate: "2026-08-19", budgetYen: 80_000 },
      SUCCESSOR_ID,
    );
    expect(response.status).toBe(
      code === "PERIOD_MULTIPLE_SUCCESSORS" ? 409 : 400,
    );
    expect(await response.json()).toMatchObject({ error: { code } });
  });

  it("rejects displaced successor data before returning a proposal", async () => {
    const fixture = createFixture(NOW);
    await seedLinkedPeriods(fixture);
    expect((await addSuccessorEntry(fixture)).status).toBe(200);

    const response = await put(fixture, UPDATE_REQUEST);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: {
        code: "PERIOD_HAS_OUT_OF_RANGE_ENTRIES",
        message:
          "期間外に出る日次データが存在するため、この変更は適用できません。",
      },
    });
    expect(await readPeriods(fixture)).toMatchObject(UNCHANGED_PERIODS);
  });

  it("rejects confirm-time successor data atomically", async () => {
    const { fixture, preview } = await createLinkedPeriodPreview();
    expect((await addSuccessorEntry(fixture)).status).toBe(200);

    const response = await put(fixture, {
      ...UPDATE_REQUEST,
      confirmation: preview.proposal,
    });

    await expectBoundaryConflict(fixture, response);
  });

  it("keeps ordinary updates on the direct summary contract", async () => {
    const fixture = createFixture(NOW);
    await seedLinkedPeriods(fixture);

    const budgetResponse = await put(fixture, {
      startDate: "2026-06-21",
      endDate: "2026-07-20",
      budgetYen: 111_000,
    });
    const startResponse = await put(fixture, {
      startDate: "2026-06-22",
      endDate: "2026-07-20",
      budgetYen: 111_000,
    });

    expect(budgetResponse.status).toBe(200);
    await expect(budgetResponse.json()).resolves.toMatchObject({
      periodId: TARGET_ID,
      budgetYen: 111_000,
    });
    expect(startResponse.status).toBe(200);
    await expect(startResponse.json()).resolves.toMatchObject({
      periodId: TARGET_ID,
      startDate: "2026-06-22",
    });
  });

  it("proposes linked shortening, rejects a broken link and updates a standalone period", async () => {
    const linked = createFixture(NOW);
    await seedLinkedPeriods(linked);
    const gap = createD1BoundaryHarness({
      periods: gapSuccessorRows,
    });
    const standalone = createFixture(NOW);
    await runApiEffect(
      standalone.services.createPeriod({
        id: TARGET_ID,
        startDate: "2026-06-21",
        endDate: "2026-07-20",
        budgetYen: 100_000,
      }),
    );

    const shortening = await put(linked, {
      ...UPDATE_REQUEST,
      endDate: "2026-07-19",
    });
    const nonOverlap = await gap.put({
      ...UPDATE_REQUEST,
      endDate: "2026-07-19",
    });
    const noSuccessor = await put(standalone, UPDATE_REQUEST);

    expect(shortening.status).toBe(409);
    expect(
      Object.keys(((await shortening.json()) as PreviewBody).proposal).sort(),
    ).toEqual(["editedPeriodId", "next", "previous"]);
    expect(nonOverlap.status).toBe(400);
    await expect(nonOverlap.json()).resolves.toEqual({
      error: {
        code: "PERIOD_CONTINUITY_VIOLATION",
        message: "前後の予算期間との連続性が不正です。",
      },
    });
    expect(noSuccessor.status).toBe(200);
    await expect(noSuccessor.json()).resolves.toMatchObject({
      periodId: TARGET_ID,
      endDate: "2026-07-21",
    });
  });
});
