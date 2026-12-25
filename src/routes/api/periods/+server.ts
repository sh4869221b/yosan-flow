import type { RequestHandler } from "@sveltejs/kit";
import type { TracingAdapter } from "#lib/server/observability/tracing.ts";
import { getRequestTracing } from "#lib/server/observability/tracing-workers.ts";
import { runApiEffect } from "#lib/server/effect/runtime.ts";
import {
  observeMutationInitialization,
  runMutationResponse,
} from "#lib/server/observability/mutation-response.ts";
import {
  getApiServices,
  type InMemoryApiServices,
} from "#lib/server/services/month-summary-service.ts";
import {
  parseNonNegativeIntegerYen,
  parseNewPeriodId,
  parsePeriodId,
  parseRequestBodyObject,
  toApiErrorResponse,
} from "#lib/server/validation/month.ts";
import { parseDate } from "#lib/server/validation/day.ts";
import { assertValidPeriodRange } from "#lib/server/db/budget-period-validation-coordinator.ts";

type PeriodsRouteDependencies = {
  services: InMemoryApiServices;
  tracing?: TracingAdapter;
};

export function _createPeriodsHandler(
  dependencies: PeriodsRouteDependencies,
): RequestHandler {
  return async ({ request }) =>
    runMutationResponse(
      "period.create",
      async () => {
        const body = await runApiEffect(parseRequestBodyObject(request));
        const id = parseNewPeriodId(body.id);
        const startDate = parseDate(body.startDate);
        const endDate = parseDate(body.endDate);
        const budgetYen = parseNonNegativeIntegerYen(
          body.budgetYen,
          "budgetYen",
        );
        assertValidPeriodRange(startDate, endDate);
        const predecessorPeriodId =
          body.predecessorPeriodId == null
            ? null
            : parsePeriodId(body.predecessorPeriodId);

        const period = await runApiEffect(
          dependencies.services.createPeriod({
            id,
            startDate,
            endDate,
            budgetYen,
            predecessorPeriodId,
          }),
        );

        return { response: Response.json(period, { status: 201 }) };
      },
      dependencies.tracing,
    );
}

export function _createPeriodsListHandler(
  dependencies: PeriodsRouteDependencies,
): RequestHandler {
  return async () => {
    try {
      const [periods, epoch] = await Promise.all([
        runApiEffect(dependencies.services.listPeriods()),
        runApiEffect(dependencies.services.getDayEntryEpoch()),
      ]);
      return Response.json(
        { periods },
        {
          headers: { "cache-control": "no-store", "day-entry-epoch": epoch },
        },
      );
    } catch (error) {
      return toApiErrorResponse(error);
    }
  };
}

export const POST: RequestHandler = async (event) => {
  return _createPeriodsHandler({
    services: observeMutationInitialization("period.create", () =>
      getApiServices(),
    ),
    tracing: getRequestTracing(),
  })(event);
};

export const GET: RequestHandler = async (event) => {
  return _createPeriodsListHandler({
    services: getApiServices(),
  })(event);
};
