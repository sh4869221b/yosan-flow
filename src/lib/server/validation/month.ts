import { Effect, Predicate } from "effect";
import { isSafeYen } from "#lib/server/domain/yen.ts";
import { toApiErrorResponseResult } from "#lib/server/effect/result.ts";
import { ApiRouteError } from "#lib/server/effect/api-route-error.ts";
import {
  isNonBlankPeriodId,
  isReservedPeriodId,
  isWellFormedPeriodId,
} from "#lib/period-id.js";

export { ApiRouteError };

export function parsePeriodId(value: unknown): string {
  if (!isNonBlankPeriodId(value)) {
    throw new ApiRouteError(
      400,
      "INVALID_PERIOD_ID",
      "periodId を指定してください。",
    );
  }
  return value;
}

export function parseNewPeriodId(value: unknown): string {
  if (isReservedPeriodId(value)) {
    throw new ApiRouteError(
      400,
      "INVALID_PERIOD_ID",
      "期間IDに「.」や「..」は使用できません。",
    );
  }
  const id = parsePeriodId(value);
  if (!isWellFormedPeriodId(id)) {
    throw new ApiRouteError(
      400,
      "INVALID_PERIOD_ID",
      "期間IDに単独のサロゲート文字は使用できません。",
    );
  }
  return id;
}

export function parseNonNegativeIntegerYen(
  value: unknown,
  fieldName: string,
): number {
  if (!isSafeYen(value)) {
    throw new ApiRouteError(
      400,
      "INVALID_AMOUNT",
      `${fieldName} は 0 以上の整数で指定してください。`,
    );
  }

  return value;
}

export function invalidBody(): ApiRouteError {
  return new ApiRouteError(400, "INVALID_BODY", "リクエスト JSON が不正です。");
}

export function parseRequestBodyObject(
  request: Request,
): Effect.Effect<Readonly<Record<string, unknown>>, ApiRouteError> {
  return Effect.tryPromise<unknown, ApiRouteError>({
    try: () => request.json(),
    catch: invalidBody,
  }).pipe(Effect.filterOrFail(Predicate.isReadonlyObject, invalidBody));
}

export function toApiErrorResponse(error: unknown): Response {
  const result = toApiErrorResponseResult(error);
  return Response.json(result.body, { status: result.status });
}
