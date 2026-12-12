<script lang="ts">
  import { tick } from "svelte";
  import CalendarDays from "@lucide/svelte/icons/calendar-days";
  import CalendarPlus from "@lucide/svelte/icons/calendar-plus";
  import { createDashboardPageController } from "#lib/dashboard/page-controller.svelte.ts";
  import BudgetSummary from "#lib/components/BudgetSummary.svelte";
  import { Button } from "#lib/components/ui/button/index.ts";
  import * as Card from "#lib/components/ui/card/index.ts";
  import PeriodCalendar from "#lib/components/PeriodCalendar.svelte";
  import CreatePeriodPanel from "./CreatePeriodPanel.svelte";
  import DashboardPeriodHeader from "./DashboardPeriodHeader.svelte";
  import PeriodSettingsPanel from "./PeriodSettingsPanel.svelte";
  import ResponsiveActionPanel from "./ResponsiveActionPanel.svelte";
  import type { DaySaveSuccess } from "#lib/dashboard/controller-types.ts";

  type Controller = ReturnType<typeof createDashboardPageController>;

  type Props = {
    controller: Controller;
    today: string;
    daySaveSuccess?: DaySaveSuccess | null;
    onDayEntryRequested?: (_payload: {
      readonly date: string;
      readonly periodId: string;
      readonly element: HTMLElement | null;
    }) => void;
  };

  let {
    controller,
    today,
    daySaveSuccess = null,
    onDayEntryRequested = () => {},
  }: Props = $props();
  let focusIntent = $state<"selection" | "retry" | null>(null);
  let requestedPeriodId = $state<string | null>(null);
  let additionalCreatePanel: ResponsiveActionPanel | undefined = $state();
  let additionalCreateOpen = $state(false);
  let focusCreatedPeriodOnClose = false;
  let initialCreateActive = $state(false);
  let createFocusIntent = $state<"initial" | "additional" | null>(null);
  let createSourceElement: HTMLElement | null = null;

  function submitCreate(surface: "initial" | "additional"): void {
    createFocusIntent = surface;
    createSourceElement =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    if (surface === "initial") initialCreateActive = true;
    controller.createInitialPeriod();
  }

  function retryCreate(surface: "initial" | "additional"): void {
    createFocusIntent = surface;
    controller.refreshCreatedPeriod();
  }

  function closeAdditionalCreate(): void {
    createFocusIntent = null;
    if (additionalCreatePanel) {
      additionalCreateOpen = false;
      if (!additionalCreatePanel.isMobile())
        additionalCreatePanel.focusTrigger();
    } else {
      document.getElementById("period-settings-heading")?.focus();
    }
  }

  function focusTarget(selector: string): void {
    void tick().then(() =>
      document.querySelector<HTMLElement>(selector)?.focus(),
    );
  }

  function restoreSelectedPeriod(): void {
    const select = document.querySelector('[data-testid="period-select"]');
    if (select instanceof HTMLSelectElement && controller.selectedPeriodId) {
      select.value = controller.selectedPeriodId;
    }
  }

  function selectPeriod(payload: { readonly periodId: string }): void {
    createFocusIntent = null;
    requestedPeriodId = payload.periodId;
    focusIntent = "selection";
    controller.handleSelectPeriod(payload);
  }

  function retrySummary(): void {
    const periodId =
      requestedPeriodId ??
      controller.selectedPeriodId ??
      controller.periods[0]?.id;
    if (!periodId) return;
    requestedPeriodId = periodId;
    focusIntent = "retry";
    controller.handleSelectPeriod({ periodId });
  }

  const todayInPeriod = $derived(
    controller.summary != null &&
      today >= controller.summary.startDate &&
      today <= controller.summary.endDate,
  );
  const todayEntryDisabled = $derived(
    controller.summaryLoading ||
      controller.periodInteractionDisabled ||
      controller.summary?.periodId !== controller.selectedPeriodId,
  );

  function requestTodayEntry(event: MouseEvent): void {
    if (!todayInPeriod || todayEntryDisabled) return;
    requestCalendarDayEntry(
      { date: today },
      event.currentTarget as HTMLElement,
    );
  }

  function requestCalendarDayEntry(
    payload: { readonly date: string },
    origin?: HTMLElement,
  ): void {
    const summary = controller.summary;
    if (
      controller.summaryLoading ||
      controller.periodInteractionDisabled ||
      summary?.periodId !== controller.selectedPeriodId
    ) {
      return;
    }
    onDayEntryRequested({
      date: payload.date,
      periodId: summary.periodId,
      element:
        origin ??
        document.querySelector<HTMLElement>(
          `[data-testid="calendar-day-${payload.date}"]`,
        ),
    });
    controller.openDayEntry(payload);
  }

  $effect(() => {
    if (!focusIntent || controller.summaryLoading) return;

    if (controller.summaryError) {
      if (focusIntent === "selection") restoreSelectedPeriod();
      focusTarget(
        focusIntent === "retry"
          ? "#page-error-heading"
          : '[data-testid="period-select"]',
      );
      focusIntent = null;
      return;
    }

    if (
      requestedPeriodId &&
      controller.summary?.periodId === requestedPeriodId
    ) {
      focusTarget("#selected-period-heading");
      focusIntent = null;
    }
  });

  function restoreCreatedFocus(
    surface: "initial" | "additional",
    periodId: string | null,
    succeeded: boolean,
    pending: boolean,
    error: string | null,
  ): void {
    if (
      succeeded &&
      !controller.createdRefreshPending &&
      controller.createdPeriodId === periodId &&
      controller.selectedPeriodId === periodId &&
      controller.summary?.periodId === periodId
    ) {
      if (surface === "additional" && additionalCreatePanel?.isMobile()) {
        focusCreatedPeriodOnClose = true;
        additionalCreateOpen = false;
      } else {
        document.getElementById("selected-period-heading")?.focus();
      }
    } else if (
      pending &&
      error &&
      controller.createdRefreshPending &&
      controller.createdPeriodId === periodId
    ) {
      document
        .getElementById(
          surface === "initial"
            ? "initial-period-created-heading"
            : "create-period-created-heading",
        )
        ?.focus();
    } else if (
      !pending &&
      error &&
      document.activeElement === document.body &&
      createSourceElement?.isConnected
    ) {
      createSourceElement.focus();
    }
  }

  $effect(() => {
    const surface = createFocusIntent;
    if (!surface || controller.createSaving || controller.createdRefreshing)
      return;
    const periodId = controller.createdPeriodId;
    const pending = controller.createdRefreshPending;
    const error = controller.createError;
    const succeeded =
      !pending &&
      !error &&
      periodId != null &&
      controller.selectedPeriodId === periodId &&
      controller.summary?.periodId === periodId;
    if (!pending) initialCreateActive = false;

    void tick().then(() => {
      if (
        createFocusIntent !== surface ||
        controller.createSaving ||
        controller.createdRefreshing
      )
        return;
      if (surface === "additional" && !additionalCreateOpen) {
        createFocusIntent = null;
        return;
      }
      restoreCreatedFocus(surface, periodId, succeeded, pending, error);
      createFocusIntent = null;
    });
  });
</script>

{#snippet todayAction()}
  {#if todayInPeriod}
    <Button
      type="button"
      disabled={todayEntryDisabled}
      onclick={requestTodayEntry}
    >
      今日の支出を追加
    </Button>
  {/if}
{/snippet}

{#snippet primaryWorkspace(summary: NonNullable<Controller["summary"]>)}
  <section aria-label="日別入力">
    <Card.Root class="gap-4">
      <Card.Header>
        <div class="flex items-center gap-4 max-[760px]:items-start">
          <span
            class="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-icon-foreground"
            aria-hidden="true"
          >
            <CalendarDays size={25} strokeWidth={2.4} />
          </span>
          <div class="min-w-0 flex-1">
            <h2
              class="text-[clamp(1.25rem,2vw,1.55rem)] leading-tight font-bold max-[760px]:text-base"
            >
              日別の支出
            </h2>
          </div>
        </div>
      </Card.Header>
      <Card.Content>
        <section aria-labelledby="period-calendar-heading">
          <h2 id="period-calendar-heading" class="sr-only" tabindex="-1">
            カレンダー
          </h2>
          {#key summary.periodId}
            <PeriodCalendar
              rows={summary.dailyRows}
              startDate={summary.startDate}
              endDate={summary.endDate}
              {today}
              disabled={controller.summaryLoading ||
                controller.periodInteractionDisabled ||
                summary.periodId !== controller.selectedPeriodId}
              disabledReason={controller.summaryLoading
                ? "期間を読み込み中です"
                : "期間の操作が完了するまで入力できません"}
              requestEdit={requestCalendarDayEntry}
            />
            {#if daySaveSuccess?.periodId === controller.selectedPeriodId}
              <p
                class="motion-feedback"
                data-testid="day-entry-save-status"
                role="status"
              >
                {daySaveSuccess.date} の支出を保存しました。
              </p>
            {/if}
            {#if controller.daySummarySyncPending}
              <div class="mt-2 flex flex-wrap items-center gap-2">
                <p role="alert" data-testid="day-entry-summary-unsynced">
                  支出は保存済みです。表示中の集計はまだ更新されていません。
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={controller.daySummarySyncRefreshing}
                  onclick={controller.retryDaySummarySync}
                >
                  集計を再取得
                </Button>
              </div>
            {/if}
          {/key}
        </section>
      </Card.Content>
    </Card.Root>
  </section>
{/snippet}

<section class="workspace-shell">
  {#if initialCreateActive || (controller.periods.length === 0 && !controller.summaryLoading && !controller.summaryError)}
    <section
      data-testid="create-period-panel"
      aria-labelledby="empty-period-heading"
    >
      <Card.Root class="gap-4">
        <Card.Header class="gap-3">
          <span
            class="inline-flex size-11 items-center justify-center rounded-full bg-accent text-icon-foreground"
            aria-hidden="true"
          >
            <CalendarDays size={25} strokeWidth={2.4} />
          </span>
          <h1
            id="empty-period-heading"
            class="text-[clamp(1.25rem,2vw,1.55rem)] font-bold"
            tabindex="-1"
          >
            最初の予算期間を作成
          </h1>
        </Card.Header>
        <Card.Content>
          <CreatePeriodPanel
            variant="empty-state"
            {controller}
            onSubmit={() => submitCreate("initial")}
            onRetry={() => retryCreate("initial")}
          />
        </Card.Content>
      </Card.Root>
    </section>
  {:else}
    <DashboardPeriodHeader
      {today}
      summary={controller.summary}
      periods={controller.periods}
      selectedPeriodId={controller.selectedPeriodId}
      saving={controller.periodInteractionDisabled}
      interactionDisabled={controller.periodInteractionDisabled}
      loading={controller.summaryLoading}
      {selectPeriod}
    />

    {#if controller.summaryError || focusIntent === "retry"}
      <section
        aria-labelledby="page-error-heading"
        aria-busy={controller.summaryLoading}
      >
        <Card.Root class="gap-3">
          <Card.Header>
            <h2
              id="page-error-heading"
              class="text-[clamp(1.25rem,2vw,1.55rem)] font-bold"
              tabindex="-1"
            >
              読み込みに失敗しました
            </h2>
          </Card.Header>
          <Card.Content class="grid justify-items-start gap-3">
            {#if controller.summaryError}
              <p role="alert">{controller.summaryError}</p>
            {:else}
              <p role="status">読み込み中...</p>
            {/if}
            <Button type="button" onclick={retrySummary}>再読み込み</Button>
          </Card.Content>
        </Card.Root>
      </section>
    {/if}

    <BudgetSummary
      summary={controller.summary}
      loading={controller.summaryLoading}
      {todayAction}
    />

    {#if controller.summary}
      {@render primaryWorkspace(controller.summary)}
    {/if}

    <section class="grid content-start gap-3">
      <section aria-labelledby="period-settings-heading">
        <h2 id="period-settings-heading" class="sr-only" tabindex="-1">
          期間設定
        </h2>
        <PeriodSettingsPanel {controller} />
      </section>
      <ResponsiveActionPanel
        bind:this={additionalCreatePanel}
        bind:open={additionalCreateOpen}
        title="次の予算期間を作成する"
        testId="create-period-panel"
        sheetTestId="create-period-sheet"
        onClose={() => {
          if (createFocusIntent === "additional") createFocusIntent = null;
        }}
        onCloseAutoFocus={(event) => {
          if (focusCreatedPeriodOnClose) {
            event.preventDefault();
            focusCreatedPeriodOnClose = false;
            document.getElementById("selected-period-heading")?.focus();
          }
        }}
      >
        {#snippet icon()}
          <CalendarPlus size={20} strokeWidth={2.4} aria-hidden="true" />
        {/snippet}
        <CreatePeriodPanel
          variant="secondary-action"
          {controller}
          onSubmit={() => submitCreate("additional")}
          onRetry={() => retryCreate("additional")}
          onCancel={closeAdditionalCreate}
        />
      </ResponsiveActionPanel>
    </section>
  {/if}
</section>

<style>
  .workspace-shell {
    display: grid;
    gap: 1rem;
    grid-template-columns: minmax(0, 1.45fr) minmax(20rem, 0.9fr);
  }

  .workspace-shell > :global(.summary-header),
  .workspace-shell > section[aria-labelledby="page-error-heading"],
  .workspace-shell
    > :global(section[aria-labelledby="budget-summary-heading"]) {
    grid-column: 1 / -1;
  }

  @media (max-width: 900px) {
    .workspace-shell {
      grid-template-columns: 1fr;
    }
  }
</style>
