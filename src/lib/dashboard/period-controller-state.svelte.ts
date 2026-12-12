import { Effect } from "effect";
import { runClientEffect } from "#lib/dashboard/client-effect.ts";
import { createPeriodRefreshEffects } from "#lib/dashboard/period-controller-refresh-effect.ts";
import { createPeriodConfirmationEffects } from "#lib/dashboard/period-controller-confirm-effect.ts";
import type {
  PeriodOption,
  PeriodSummary,
} from "#lib/dashboard/controller-types.ts";
import { createPeriodControllerActions } from "#lib/dashboard/period-controller-actions.svelte.ts";
import { createPeriodCreateState } from "#lib/dashboard/period-create-state.svelte.ts";
import {
  createPeriodUpdateEffect,
  type PeriodUpdateDependencies,
} from "#lib/dashboard/period-controller-update-effect.ts";
import { getInitialPeriodControllerState } from "#lib/dashboard/period-controller-initial-state.ts";
import { createPeriodUpdateConfirmationState } from "#lib/dashboard/period-update-confirmation-state.svelte.ts";
import { createPeriodSummaryRequestTracker } from "#lib/dashboard/period-summary-request-tracker.ts";
import { createPeriodSummaryRevision } from "#lib/dashboard/period-summary-revision.ts";
import {
  createPeriodSettingsState,
  type PeriodSettingsSubmission,
} from "#lib/dashboard/period-settings-state.svelte.ts";
import type { PageData } from "../../routes/$types";

export function createPeriodControllerState(
  data: PageData,
  summaryRevision = createPeriodSummaryRevision(),
  onPeriodChanged: () => void = () => undefined,
) {
  const initialState = getInitialPeriodControllerState(data);
  const summaryRequests = createPeriodSummaryRequestTracker(summaryRevision);

  let periods = $state.raw<PeriodOption[]>(initialState.periods);
  let selectedPeriodId = $state<string | null>(initialState.selectedPeriodId);
  let summary = $state.raw<PeriodSummary | null>(initialState.summary);
  let summaryLoading = $state(false);
  let summaryError = $state(initialState.summaryError);
  const createState = createPeriodCreateState({
    startDate: initialState.createStartDate,
  });
  const confirmationState = createPeriodUpdateConfirmationState({
    getSelectedPeriodId: () => selectedPeriodId,
    summaryRevision,
  });

  const interactionDisabled = () =>
    settings.budget.saving ||
    settings.range.saving ||
    createState.periodSaving ||
    confirmationState.confirmSaving ||
    confirmationState.refreshing ||
    confirmationState.pending != null;
  const settings = createPeriodSettingsState({
    getSummary: () => summary,
    getResetDisabled: interactionDisabled,
  });

  function publishSummary(
    nextSummary: PeriodSummary | null,
    submission?: PeriodSettingsSubmission,
  ): void {
    settings.adopt(nextSummary, submission);
    if (nextSummary != null) {
      const periodChanged = selectedPeriodId !== nextSummary.periodId;
      summaryRevision.advance(nextSummary.periodId);
      selectedPeriodId = nextSummary.periodId;
      if (periodChanged) onPeriodChanged();
    }
    summary = nextSummary;
    if (nextSummary == null) confirmationState.clear();
    else confirmationState.dropIfStale();
  }

  const {
    refreshSummaryEffect,
    refreshOnResumeEffect,
    refreshPeriodListEffect,
  } = createPeriodRefreshEffects({
    summaryRequests,
    summaryRevision,
    publishSummary,
    getSelectedPeriodId: () => selectedPeriodId,
    setLoading: (value) => {
      summaryLoading = value;
    },
    setError: (value) => {
      summaryError = value;
    },
    setPeriods: (value) => {
      periods = value;
    },
    selectEmpty: () => {
      const periodChanged = selectedPeriodId != null;
      selectedPeriodId = null;
      if (periodChanged) onPeriodChanged();
    },
  });

  const periodUpdateDependencies: PeriodUpdateDependencies = {
    confirmationState,
    getSelectedPeriodId: () => selectedPeriodId,
    getSummary: () => summary,
    getSummaryLoading: () => summaryLoading,
    publishSummary,
    publishUnavailableSummary: ({ period, linkedPeriod, message }) => {
      periods = periods.map((option) => {
        if (option.id === period.id) return period;
        return option.id === linkedPeriod?.id ? linkedPeriod : option;
      });
      summaryRevision.advance(period.id);
      publishSummary(null);
      summaryError = `期間の設定は保存済みです。${message}`;
    },
    refreshPeriodListEffect,
    refreshSummaryEffect,
    setError: settings.setError,
    setSaving: settings.setSaving,
    summaryRequests,
    summaryRevision,
  };
  const savePeriodUpdate = createPeriodUpdateEffect(periodUpdateDependencies);
  const confirmationEffects = createPeriodConfirmationEffects({
    ...periodUpdateDependencies,
    resetRange: settings.range.reset,
  });

  const createDependencies = {
    ...periodUpdateDependencies,
    createState,
    getPeriods: () => periods,
    setPeriods: (nextPeriods: PeriodOption[]) => (periods = nextPeriods),
    setSummaryLoading: (loading: boolean) => (summaryLoading = loading),
  };

  return {
    budget: settings.budget,
    range: settings.range,
    navigateToPeriod(data: PageData): void {
      periods = data.periods;
      if (data.selectedPeriodId === selectedPeriodId && !summaryLoading) return;
      confirmationState.clear();
      if (data.selectedPeriodId === null) {
        summaryRequests.start(null);
        summaryLoading = false;
        summaryError = null;
        selectedPeriodId = null;
        publishSummary(null);
        onPeriodChanged();
        return;
      }
      // Route loading can overlap local writes. Reuse the guarded summary read.
      runClientEffect(refreshSummaryEffect(data.selectedPeriodId));
    },
    get periods() {
      return periods;
    },
    get selectedPeriodId() {
      return selectedPeriodId;
    },
    get summary() {
      return summary;
    },
    get summaryLoading() {
      return summaryLoading;
    },
    get summaryError() {
      return summaryError;
    },
    get confirmSaving() {
      return confirmationState.confirmSaving;
    },
    confirmation: confirmationState,
    get periodUpdateProposal() {
      return confirmationState.pending?.proposal ?? null;
    },
    get periodInteractionDisabled() {
      return interactionDisabled();
    },
    get createRangeInput() {
      return createState.createRangeInput;
    },
    get createStartDate() {
      return createState.createStartDate;
    },
    get createEndDate() {
      return createState.createEndDate;
    },
    get createPeriodId() {
      return createState.createPeriodId;
    },
    set createPeriodId(value: string) {
      createState.createPeriodId = value;
    },
    get createBudgetInput() {
      return createState.createBudgetInput;
    },
    set createBudgetInput(value: string) {
      createState.createBudgetInput = value;
    },
    get createBudgetValue() {
      return createState.createBudgetValue;
    },
    get createSaving() {
      return createState.createSaving;
    },
    get createdRefreshing() {
      return createState.createdRefreshing;
    },
    get createError() {
      return createState.createError;
    },
    get createdPeriodId() {
      return createState.createdPeriodId;
    },
    get createdRefreshPending() {
      return createState.createdRefreshPending;
    },
    updateCreatePeriodRange: createState.updateRange,
    refreshOnResume(complete: () => void): void {
      runClientEffect(
        refreshOnResumeEffect().pipe(Effect.ensuring(Effect.sync(complete))),
      );
    },
    setSummary(nextSummary: PeriodSummary | null): void {
      settings.adopt(nextSummary);
      summary = nextSummary;
      if (nextSummary == null) confirmationState.clear();
      else confirmationState.dropIfStale();
    },
    ...createPeriodControllerActions({
      confirmPeriodUpdateEffect: confirmationEffects.confirm,
      refreshConfirmationEffect: confirmationEffects.refresh,
      confirmationState,
      creation: createDependencies,
      settings,
      getInteractionDisabled: interactionDisabled,
      getSummaryLoading: () => summaryLoading,
      getSummary: () => summary,
      refreshSummaryEffect,
      savePeriodUpdateEffect: savePeriodUpdate,
    }),
  };
}
