import type { PageServerLoad } from "./$types";
import { selectDashboardPeriod } from "#lib/dashboard/select-dashboard-period.ts";
import { runApiEffect } from "#lib/server/effect/runtime.ts";
import { getRequestTracing } from "#lib/server/observability/tracing-workers.ts";
import {
  getApiServices,
  getDisplayPeriodSummary,
} from "#lib/server/services/month-summary-service.ts";
import { parsePeriodId } from "#lib/server/validation/month.ts";

function resolveRequestedPeriodId(url: URL): string | null {
  const requested = url.searchParams.get("periodId");
  if (!requested) {
    return null;
  }
  try {
    return parsePeriodId(requested);
  } catch {
    return null;
  }
}

export const load = (async ({ url, setHeaders }) => {
  setHeaders({ "cache-control": "no-store" });
  const services = getApiServices();
  const tracing = getRequestTracing();
  const requestedPeriodId = resolveRequestedPeriodId(url);
  const [dashboard, dayEntryEpoch] = await Promise.all([
    runApiEffect(services.listPeriods()).then(async (periods) => {
      const today = services.jstToday();
      const selected = selectDashboardPeriod(periods, requestedPeriodId, today);
      const display = selected
        ? await runApiEffect(
            getDisplayPeriodSummary(services, selected, tracing, today),
          )
        : { summary: null };
      return {
        today,
        periods,
        selectedPeriodId: selected?.id ?? null,
        ...display,
      };
    }),
    runApiEffect(services.getDayEntryEpoch()),
  ]);
  const cutover: { dayEntryEpoch?: string } = { dayEntryEpoch };
  return { ...cutover, ...dashboard };
}) satisfies PageServerLoad;
