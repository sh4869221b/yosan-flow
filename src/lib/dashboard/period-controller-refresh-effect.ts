import { Effect, Result } from "effect";
import { periodSummaryUrl, periodsUrl } from "#lib/dashboard/api-urls.ts";
import { fetchJsonEffect } from "#lib/dashboard/fetch-json.ts";
import { createPeriodResumeRefreshEffect } from "#lib/dashboard/period-resume-refresh-effect.ts";
import type {
  PeriodOption,
  PeriodSummary,
} from "#lib/dashboard/controller-types.ts";
import type {
  PeriodRefreshError,
  PeriodRefreshCompletion,
  PeriodUpdateDependencies,
} from "#lib/dashboard/period-controller-update-effect.ts";
import type { PeriodSettingsSubmission } from "#lib/dashboard/period-settings-state.svelte.ts";
import type { PeriodListResponse } from "#lib/dashboard/types.ts";

type Dependencies = Pick<
  PeriodUpdateDependencies,
  "summaryRequests" | "summaryRevision" | "getSelectedPeriodId"
> & {
  readonly publishSummary: (
    _summary: PeriodSummary | null,
    _submission?: PeriodSettingsSubmission,
  ) => void;
  readonly setLoading: (_value: boolean) => void;
  readonly setError: (_value: string | null) => void;
  readonly setPeriods: (_value: PeriodOption[]) => void;
  readonly selectEmpty: () => void;
};
export function createPeriodRefreshEffects(dependencies: Dependencies) {
  const { summaryRequests, summaryRevision, publishSummary } = dependencies;

  function refreshSummaryEffect(
    periodId: string,
    reportError: PeriodRefreshError = true,
    submission?: PeriodSettingsSubmission,
    complete?: PeriodRefreshCompletion,
    background = false,
  ): Effect.Effect<void, never> {
    const request = summaryRequests.start(periodId);
    return Effect.gen(function* () {
      if (!background) dependencies.setLoading(true);
      dependencies.setError(null);
      if (request.mutationWasActive) {
        yield* summaryRevision.awaitMutationSettlement(
          periodId,
          request.mutationSequence,
        );
        if (summaryRequests.owns(request))
          yield* refreshSummaryEffect(
            periodId,
            reportError,
            submission,
            complete,
            background,
          );
        else complete?.("dropped");
        return;
      }
      const acceptSummary = summaryRevision.captureSummarySync(periodId);
      const result = yield* fetchJsonEffect<PeriodSummary>(
        periodSummaryUrl(periodId),
        undefined,
        "再取得に失敗しました。",
      ).pipe(Effect.result);
      if (!summaryRequests.isFresh(request)) {
        complete?.("dropped");
        return;
      }
      Result.match(result, {
        onFailure(error) {
          complete?.("failed");
          if (typeof reportError === "function") reportError(error);
          else if (reportError) dependencies.setError(error);
        },
        onSuccess(summary) {
          if (summary.periodId !== periodId) {
            complete?.("dropped");
            return;
          }
          publishSummary(summary, submission);
          acceptSummary?.();
          complete?.("accepted");
        },
      });
    }).pipe(
      Effect.ensuring(
        Effect.sync(() => {
          if (summaryRequests.owns(request)) dependencies.setLoading(false);
        }),
      ),
    );
  }

  function refreshListedPeriodEffect(
    periods: PeriodOption[],
    preferredPeriodId: string | undefined,
    reportSummaryError: PeriodRefreshError,
    submission?: PeriodSettingsSubmission,
    complete?: PeriodRefreshCompletion,
  ): Effect.Effect<void | boolean, never> {
    dependencies.setPeriods(periods);
    if (periods.length === 0) {
      complete?.("dropped");
      dependencies.selectEmpty();
      publishSummary(null);
      return Effect.void;
    }
    const matched =
      periods.find((period) => period.id === preferredPeriodId) ??
      periods.find(
        (period) => period.id === dependencies.getSelectedPeriodId(),
      ) ??
      periods[periods.length - 1];
    if (
      complete &&
      (matched.id !== preferredPeriodId ||
        dependencies.getSelectedPeriodId() !== preferredPeriodId)
    ) {
      complete("dropped");
      return Effect.succeed(false);
    }
    return refreshSummaryEffect(
      matched.id,
      reportSummaryError,
      submission,
      complete,
    );
  }

  function refreshPeriodListEffect(
    preferredPeriodId?: string,
    reportSummaryError: PeriodRefreshError = true,
    submission?: PeriodSettingsSubmission,
    complete?: PeriodRefreshCompletion,
  ): Effect.Effect<void | boolean, string> {
    const request = summaryRequests.start(
      preferredPeriodId ?? dependencies.getSelectedPeriodId(),
    );
    dependencies.setLoading(false);
    return Effect.gen(function* () {
      const result = yield* fetchJsonEffect<PeriodListResponse<PeriodOption>>(
        periodsUrl(),
        undefined,
        "保存に失敗しました。",
      ).pipe(Effect.result);
      if (!summaryRequests.owns(request)) {
        complete?.("dropped");
        return false;
      }
      if (result._tag === "Failure") {
        complete?.("failed");
        return yield* Effect.fail(result.failure);
      }
      if (complete && !summaryRequests.isFresh(request)) {
        complete("dropped");
        return false;
      }
      return yield* refreshListedPeriodEffect(
        result.success.periods ?? [],
        preferredPeriodId,
        reportSummaryError,
        submission,
        complete,
      );
    });
  }

  return {
    refreshSummaryEffect,
    refreshPeriodListEffect,
    refreshOnResumeEffect: createPeriodResumeRefreshEffect({
      ...dependencies,
      refreshSummary: (periodId) =>
        refreshSummaryEffect(periodId, true, undefined, undefined, true),
    }),
  };
}
