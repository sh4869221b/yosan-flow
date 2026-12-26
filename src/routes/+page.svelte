<script lang="ts">
  import { onMount } from "svelte";
  import { afterNavigate } from "$app/navigation";
  import { createDashboardPageController } from "#lib/dashboard/page-controller.svelte.ts";
  import { observeDashboardResume } from "#lib/dashboard/dashboard-resume.ts";
  import { getDashboardToday } from "#lib/dashboard/dashboard-current-date.ts";
  import { getJstToday } from "#lib/dashboard/date.ts";
  import DashboardWorkspace from "#lib/components/dashboard/DashboardWorkspace.svelte";
  import "#lib/components/dashboard/dashboard-shell.css";
  import DayEntryModal from "#lib/components/DayEntryModal.svelte";
  import type { PageProps } from "./$types";

  type DayEntryOrigin = {
    readonly date: string;
    readonly element: HTMLElement | null;
    readonly periodId: string;
  };

  let { data }: PageProps = $props();
  const controller = createDashboardPageController(() => data);
  let dayEntryOrigin = $state<DayEntryOrigin | null>(null);
  let hydrated = $state(false);
  let resumeRequested = $state(false);
  let resumeRefreshing = $state(false);
  let todayFallback = $state<string | null>(null);
  const today = $derived(
    getDashboardToday(controller.summary, todayFallback ?? data.today),
  );
  const resumeBlocked = $derived(
    resumeRefreshing ||
      controller.summaryLoading ||
      controller.periodInteractionDisabled,
  );

  afterNavigate(({ from, to }) => {
    if (
      from?.route.id === to?.route.id &&
      from?.url.searchParams.get("periodId") !==
        to?.url.searchParams.get("periodId")
    ) {
      controller.navigateToPeriod(data);
    }
  });

  $effect(() => {
    if (!resumeRequested || resumeBlocked) {
      return;
    }
    resumeRequested = false;
    resumeRefreshing = true;
    controller.refreshOnResume(() => {
      todayFallback = getJstToday();
      resumeRefreshing = false;
    });
  });

  onMount(() => {
    hydrated = true;
    return observeDashboardResume(document, window, (requiresFollowUp) => {
      if (!resumeRefreshing || requiresFollowUp) {
        resumeRequested = true;
      }
    });
  });

  function rememberDayEntryOrigin(origin: DayEntryOrigin): void {
    dayEntryOrigin = origin;
  }

  function restoreDayEntryFocus(event: Event): void {
    event.preventDefault();
    const origin = dayEntryOrigin;
    dayEntryOrigin = null;
    if (controller.dayEntryCloseReason === "period-change") return;
    const trigger =
      origin?.periodId === controller.selectedPeriodId ? origin.element : null;
    focusDayEntryTarget(trigger);
  }

  function focusDayEntryTarget(trigger: HTMLElement | null): void {
    const target = [
      trigger,
      document.getElementById("period-calendar-heading"),
      document.querySelector<HTMLElement>('[data-testid="period-select"]'),
      document.getElementById("empty-period-heading"),
    ].find((element) => element?.isConnected);
    target?.focus();
  }
</script>

<svelte:head>
  <title>予算ダッシュボード | Yosan Flow</title>
</svelte:head>

<main class="dashboard-page" aria-busy={!hydrated}>
  <DashboardWorkspace
    {controller}
    {today}
    daySaveSuccess={controller.daySaveSuccess}
    onDayEntryRequested={rememberDayEntryOrigin}
  />

  <DayEntryModal
    isOpen={controller.modalOpen}
    date={controller.selectedDate}
    currentUsedYen={controller.selectedRow?.usedYen ?? 0}
    isPlanned={controller.selectedRow?.label === "planned"}
    saving={controller.modalSaving}
    errorMessage={controller.modalError}
    historyErrorMessage={controller.historyError}
    historyLoading={controller.historyLoading}
    historyMutatingId={controller.historyMutatingId}
    histories={controller.histories}
    bind:inputYen={controller.modalInputYen}
    inputValue={controller.modalInputValue}
    bind:memo={controller.modalMemo}
    previewAfterYen={controller.modalPreviewAfterYen}
    previewRemainingYen={controller.modalPreviewRemainingYen}
    previewRecommendedYen={controller.modalPreviewRecommendedYen}
    previewError={controller.modalPreviewError}
    close={controller.closeDayEntry}
    onCloseAutoFocus={restoreDayEntryFocus}
    save={controller.submitDayEntry}
    retryHistory={controller.retryHistory}
    updateHistory={controller.updateHistory}
    deleteHistory={controller.deleteHistory}
  />
</main>
