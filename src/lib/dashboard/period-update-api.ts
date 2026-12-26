import { Effect } from "effect";
import { isReadonlyObject } from "effect/Predicate";
import type { PeriodSummary } from "#lib/dashboard/controller-types.ts";
import { parseApiError, readJsonEffect } from "#lib/dashboard/json-response.ts";
import {
  isPeriodSummary,
  parseProposal,
  parseSavedWithoutSummary,
} from "#lib/dashboard/period-update-payload.ts";
import type {
  PeriodBoundaryUpdateProposal,
  PeriodSnapshot,
  PeriodUpdateRequest,
} from "#lib/server/services/period-update/period-update-types.ts";

export type { PeriodBoundaryUpdateProposal, PeriodUpdateRequest };

export type PeriodUpdateConfirmationRequest = PeriodUpdateRequest & {
  readonly confirmation: PeriodBoundaryUpdateProposal;
};

export type PeriodUpdateApiOutcome =
  | { readonly kind: "updated"; readonly summary: PeriodSummary }
  | {
      readonly kind: "saved-without-summary";
      readonly period: PeriodSnapshot;
      readonly linkedPeriod: PeriodSnapshot | null;
      readonly message: string;
    }
  | {
      readonly kind: "confirmation-required";
      readonly proposal: PeriodBoundaryUpdateProposal;
    }
  | {
      readonly kind: "error";
      readonly code: string | null;
      readonly message: string;
    };

const confirmationErrorCode = "PERIOD_BOUNDARY_CONFIRMATION_REQUIRED";

function parseBody(
  status: number,
  body: unknown,
  fallback: string,
): PeriodUpdateApiOutcome {
  if (status === 200) {
    if (isPeriodSummary(body)) return { kind: "updated", summary: body };
    const saved = parseSavedWithoutSummary(body);
    if (saved) return { kind: "saved-without-summary", ...saved };
  }
  const error = parseApiError(body, fallback);
  if (
    status === 409 &&
    error.code === confirmationErrorCode &&
    isReadonlyObject(body)
  ) {
    const proposal = parseProposal(body.proposal);
    if (proposal) return { kind: "confirmation-required", proposal };
  }
  return { kind: "error", ...error };
}

export function parsePeriodUpdateResponseEffect(
  response: Response,
  fallback: string,
): Effect.Effect<PeriodUpdateApiOutcome, never> {
  return readJsonEffect<unknown>(response, fallback).pipe(
    Effect.match({
      onFailure: (message) => ({ kind: "error", code: null, message }),
      onSuccess: (body) => parseBody(response.status, body, fallback),
    }),
  );
}

export function fetchPeriodUpdateEffect(
  url: string,
  init: RequestInit,
  fallback: string,
): Effect.Effect<PeriodUpdateApiOutcome, never> {
  return Effect.tryPromise({
    try: () => fetch(url, init),
    catch: () => fallback,
  }).pipe(
    Effect.matchEffect({
      onFailure: () =>
        Effect.succeed({ kind: "error", code: null, message: fallback }),
      onSuccess: (response) =>
        parsePeriodUpdateResponseEffect(response, fallback),
    }),
  );
}
