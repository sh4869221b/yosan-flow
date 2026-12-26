import { Effect } from "effect";
import { SvelteMap } from "svelte/reactivity";
import { runClientEffect } from "#lib/dashboard/client-effect.ts";

export function createDayEntrySyncState(
  getSelectedPeriodId: () => string | null,
) {
  const pending = new SvelteMap<string, () => void>();
  const refreshing = new SvelteMap<string, true>();

  return {
    markPending(periodId: string): void {
      const acceptSummary = () => {
        if (pending.get(periodId) === acceptSummary) pending.delete(periodId);
      };
      pending.set(periodId, acceptSummary);
    },
    captureSummarySync(periodId: string): (() => void) | undefined {
      return pending.get(periodId);
    },
    get pending() {
      const periodId = getSelectedPeriodId();
      return periodId !== null && pending.has(periodId);
    },
    get refreshing() {
      const periodId = getSelectedPeriodId();
      return periodId !== null && refreshing.has(periodId);
    },
    retry(refresh: (_periodId: string) => Effect.Effect<void, never>): void {
      const periodId = getSelectedPeriodId();
      if (periodId === null || refreshing.has(periodId)) return;
      if (!pending.has(periodId)) return;
      refreshing.set(periodId, true);
      runClientEffect(
        refresh(periodId).pipe(
          Effect.ensuring(
            Effect.sync(() => {
              refreshing.delete(periodId);
            }),
          ),
        ),
      );
    },
  };
}
