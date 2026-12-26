import { Effect } from "effect";
import { periodSummaryUrl } from "#lib/dashboard/api-urls.ts";
import type {
  DailyRow,
  PeriodSummary,
} from "#lib/dashboard/controller-types.ts";
import type { createDayEntrySubmissionTracker } from "#lib/dashboard/day-entry-submission-tracker.ts";
import { fetchJsonEffect } from "#lib/dashboard/fetch-json.ts";
import type { PeriodSummaryRevision } from "#lib/dashboard/period-summary-revision.ts";
import { findSummaryRow } from "#lib/dashboard/summary-rows.ts";

type Dependencies = {
  readonly captureSummarySync: (_periodId: string) => (() => void) | undefined;
  readonly getHistoryMutationSequence: (_periodId: string) => number;
  readonly getSelectedDate: () => string | null;
  readonly getSelectedPeriodId: () => string | null;
  readonly setSelectedRow: (_row: DailyRow | null) => void;
  readonly setSummary: (_summary: PeriodSummary) => void;
  readonly submissionTracker: ReturnType<
    typeof createDayEntrySubmissionTracker
  >;
  readonly summaryRevision: PeriodSummaryRevision;
};

export function createDayEntrySummaryReconciliation(
  dependencies: Dependencies,
) {
  const latestRefreshSequences = new Map<string, number>();
  let refreshSequence = 0;

  return (periodId: string): Effect.Effect<void, never> =>
    Effect.gen(function* () {
      const currentRefreshSequence = ++refreshSequence;
      const refreshSummaryRevision = dependencies.summaryRevision.get(periodId);
      const refreshSummaryMutation =
        dependencies.summaryRevision.getMutationSequence(periodId);
      latestRefreshSequences.set(periodId, currentRefreshSequence);
      const refreshMutationSequence =
        dependencies.getHistoryMutationSequence(periodId);
      const acceptSummary = dependencies.captureSummarySync(periodId);
      const ownsRefresh = (): boolean =>
        latestRefreshSequences.get(periodId) === currentRefreshSequence &&
        !dependencies.submissionTracker.hasActive(periodId) &&
        !dependencies.summaryRevision.isMutationActive(periodId) &&
        dependencies.getHistoryMutationSequence(periodId) ===
          refreshMutationSequence &&
        dependencies.summaryRevision.getMutationSequence(periodId) ===
          refreshSummaryMutation &&
        dependencies.summaryRevision.get(periodId) === refreshSummaryRevision &&
        dependencies.getSelectedPeriodId() === periodId;
      const result = yield* fetchJsonEffect<PeriodSummary>(
        periodSummaryUrl(periodId),
        undefined,
        "再取得に失敗しました。",
      ).pipe(Effect.result);
      if (
        ownsRefresh() &&
        result._tag === "Success" &&
        result.success.periodId === periodId
      ) {
        dependencies.summaryRevision.publish(
          result.success,
          dependencies.setSummary,
        );
        dependencies.setSelectedRow(
          findSummaryRow(result.success, dependencies.getSelectedDate()),
        );
        acceptSummary?.();
      }
    });
}
