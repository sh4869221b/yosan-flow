import { Predicate } from "effect";
import { isSafeYen } from "#lib/server/domain/yen.ts";
import type {
  PeriodBoundaryAfter,
  PeriodBoundaryUpdateProposal,
  PeriodSnapshot,
  PeriodUpdateRequest,
} from "#lib/server/services/period-update/period-update-types.ts";
import { assertValidPeriodRange } from "#lib/server/db/budget-period-validation-coordinator.ts";
import { parseDate } from "#lib/server/validation/day.ts";
import {
  invalidBody,
  parseNonNegativeIntegerYen,
} from "#lib/server/validation/month.ts";

function hasExactKeys(
  value: Readonly<Record<string, unknown>>,
  keys: readonly string[],
): boolean {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return (
    actual.length === expected.length &&
    actual.every((key, index) => key === expected[index])
  );
}

function parseRequiredString(value: unknown): string {
  if (typeof value !== "string" || value.length === 0) {
    throw invalidBody();
  }
  return value;
}

function parseProposalDate(value: unknown): string {
  const date = parseRequiredString(value);
  try {
    return parseDate(date);
  } catch (error) {
    if (error instanceof Error) {
      throw invalidBody();
    }
    throw error;
  }
}

function parseProposalBudget(value: unknown): number {
  if (!isSafeYen(value)) {
    throw invalidBody();
  }
  return value;
}

function parseSnapshot(value: unknown): PeriodSnapshot {
  if (
    !Predicate.isReadonlyObject(value) ||
    !hasExactKeys(value, [
      "id",
      "startDate",
      "endDate",
      "budgetYen",
      "status",
      "predecessorPeriodId",
      "createdAt",
      "updatedAt",
    ])
  ) {
    throw invalidBody();
  }
  const status = value.status;
  const predecessorPeriodId = value.predecessorPeriodId;
  if (
    (status !== "active" && status !== "closed") ||
    (predecessorPeriodId !== null && typeof predecessorPeriodId !== "string")
  ) {
    throw invalidBody();
  }
  return {
    id: parseRequiredString(value.id),
    startDate: parseProposalDate(value.startDate),
    endDate: parseProposalDate(value.endDate),
    budgetYen: parseProposalBudget(value.budgetYen),
    status,
    predecessorPeriodId,
    createdAt: parseRequiredString(value.createdAt),
    updatedAt: parseRequiredString(value.updatedAt),
  };
}

function parseAfter(value: unknown): PeriodBoundaryAfter {
  if (
    !Predicate.isReadonlyObject(value) ||
    !hasExactKeys(value, ["id", "startDate", "endDate", "budgetYen"])
  ) {
    throw invalidBody();
  }
  return {
    id: parseRequiredString(value.id),
    startDate: parseProposalDate(value.startDate),
    endDate: parseProposalDate(value.endDate),
    budgetYen: parseProposalBudget(value.budgetYen),
  };
}

function parseProposalSide(value: unknown): {
  readonly before: PeriodSnapshot;
  readonly after: PeriodBoundaryAfter;
} {
  if (
    !Predicate.isReadonlyObject(value) ||
    !hasExactKeys(value, ["before", "after"])
  ) {
    throw invalidBody();
  }
  return {
    before: parseSnapshot(value.before),
    after: parseAfter(value.after),
  };
}

function parsePeriodBoundaryUpdateProposal(
  value: unknown,
): PeriodBoundaryUpdateProposal {
  if (
    !Predicate.isReadonlyObject(value) ||
    !hasExactKeys(value, ["editedPeriodId", "previous", "next"])
  ) {
    throw invalidBody();
  }
  return {
    editedPeriodId: parseRequiredString(value.editedPeriodId),
    previous: parseProposalSide(value.previous),
    next: parseProposalSide(value.next),
  };
}

export function parsePeriodUpdateRequest(
  body: Readonly<Record<string, unknown>>,
): PeriodUpdateRequest {
  if (
    !("startDate" in body) &&
    !("endDate" in body) &&
    !("confirmation" in body) &&
    "budgetYen" in body
  ) {
    return {
      budgetYen: parseNonNegativeIntegerYen(body.budgetYen, "budgetYen"),
    };
  }
  const startDate = parseDate(
    typeof body.startDate === "string" ? body.startDate : undefined,
  );
  const endDate = parseDate(
    typeof body.endDate === "string" ? body.endDate : undefined,
  );
  const budgetYen =
    "budgetYen" in body
      ? parseNonNegativeIntegerYen(body.budgetYen, "budgetYen")
      : undefined;
  assertValidPeriodRange(startDate, endDate);
  if (!("confirmation" in body)) {
    return { startDate, endDate, budgetYen };
  }
  return {
    startDate,
    endDate,
    budgetYen,
    confirmation: parsePeriodBoundaryUpdateProposal(body.confirmation),
  };
}
