import type { RequestHandler } from "@sveltejs/kit";
import type { TracingAdapter } from "#lib/server/observability/tracing.ts";
import { getRequestTracing } from "#lib/server/observability/tracing-workers.ts";
import { runApiEffect, toEffectError } from "#lib/server/effect/runtime.ts";
import {
  observeMutationInitialization,
  runMutationResponse,
} from "#lib/server/observability/mutation-response.ts";
import {
  getApiServices,
  getDisplayPeriodSummary,
  getPeriodSummaryFromServices,
  type InMemoryApiServices,
} from "#lib/server/services/month-summary-service.ts";
import {
  parsePeriodId,
  parseRequestBodyObject,
  toApiErrorResponse,
} from "#lib/server/validation/month.ts";
import { parsePeriodUpdateRequest } from "#lib/server/validation/period-update.ts";
import { PERIOD_BOUNDARY_CONFIRMATION_REQUIRED_ERROR } from "#lib/server/services/period-update/period-update-types.ts";

type PeriodRouteDependencies = {
  services: InMemoryApiServices;
  tracing?: TracingAdapter;
};

export function _createPeriodGetHandler(
  dependencies: PeriodRouteDependencies,
): RequestHandler {
  return async ({ params }) => {
    try {
      const periodId = parsePeriodId(params.periodId);
      const summary = await runApiEffect(
        getPeriodSummaryFromServices(
          dependencies.services,
          periodId,
          dependencies.tracing,
        ),
      );
      return Response.json(summary, {
        headers: { "cache-control": "no-store" },
      });
    } catch (error) {
      if (!(error instanceof Error)) {
        return toApiErrorResponse(toEffectError(error));
      }
      return toApiErrorResponse(error);
    }
  };
}

export const GET: RequestHandler = async (event) => {
  return _createPeriodGetHandler({
    services: getApiServices(),
    tracing: getRequestTracing(),
  })(event);
};

export function _createPeriodPutHandler(
  dependencies: PeriodRouteDependencies,
): RequestHandler {
  return async ({ params, request }) =>
    runMutationResponse(
      "period.update",
      async (context) => {
        try {
          const periodId = parsePeriodId(params.periodId);
          const body = await runApiEffect(parseRequestBodyObject(request));
          const updateRequest = parsePeriodUpdateRequest(body);
          if (updateRequest.confirmation !== undefined) {
            context.operation = "period.boundary.confirm";
          }

          const result = await runApiEffect(
            dependencies.services.updatePeriod(
              periodId,
              updateRequest,
              dependencies.tracing,
            ),
          );
          switch (result.kind) {
            case "confirmation-required":
              context.operation = "period.boundary.propose";
              return {
                errorCode: "PERIOD_BOUNDARY_CONFIRMATION_REQUIRED",
                response: Response.json(
                  {
                    error: PERIOD_BOUNDARY_CONFIRMATION_REQUIRED_ERROR,
                    proposal: result.proposal,
                  },
                  { status: 409 },
                ),
              };
            case "updated": {
              const display = await runApiEffect(
                getDisplayPeriodSummary(
                  dependencies.services,
                  result.period,
                  dependencies.tracing,
                ),
              );
              return {
                response: Response.json(
                  display.summary ?? {
                    period: result.period,
                    linkedPeriod: result.linkedPeriod,
                    ...display,
                  },
                ),
              };
            }
          }
        } catch (error) {
          if (!(error instanceof Error)) {
            throw toEffectError(error);
          }
          throw error;
        }
      },
      dependencies.tracing,
    );
}

export const PUT: RequestHandler = async (event) => {
  return _createPeriodPutHandler({
    services: observeMutationInitialization("period.update", () =>
      getApiServices(),
    ),
    tracing: getRequestTracing(),
  })(event);
};
