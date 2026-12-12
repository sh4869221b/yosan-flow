<script lang="ts">
  import ClipboardList from "@lucide/svelte/icons/clipboard-list";
  import { Button } from "#lib/components/ui/button/index.ts";
  import * as Dialog from "#lib/components/ui/dialog/index.ts";
  import "./day-entry-modal.css";
  import DayEntryPreview from "#lib/components/day-entry/DayEntryPreview.svelte";
  import DayEntryForm from "#lib/components/day-entry/DayEntryForm.svelte";
  import HistoryPanel from "#lib/components/HistoryPanel.svelte";
  import type { DayEntryCloseReason } from "#lib/dashboard/controller-types.ts";
  import type { HistoryActionResult } from "#lib/dashboard/types.ts";

  type HistoryItem = {
    id: string;
    date: string;
    operationType: "add" | "overwrite";
    inputYen: number;
    beforeTotalYen: number;
    afterTotalYen: number;
    memo: string | null;
    createdAt: string;
  };

  type SavePayload = {
    date: string;
    inputYen: number;
    memo: string;
  };

  type UpdateHistoryPayload = {
    historyId: string;
    inputYen: number;
    memo: string;
  };

  type Props = {
    isOpen?: boolean;
    date?: string | null;
    currentUsedYen?: number;
    isPlanned?: boolean;
    saving?: boolean;
    errorMessage?: string | null;
    historyErrorMessage?: string | null;
    historyLoading?: boolean;
    historyMutatingId?: string | null;
    histories?: HistoryItem[];
    inputYen?: string;
    inputValue?: number | null;
    memo?: string;
    previewAfterYen?: number | null;
    previewRemainingYen?: number | null;
    previewRecommendedYen?: number | null;
    previewError?: string | null;
    close?: (_reason: DayEntryCloseReason) => void;
    onCloseAutoFocus?: (_event: Event) => void;
    save?: (_payload: SavePayload) => void;
    retryHistory?: (_date: string) => Promise<HistoryActionResult>;
    updateHistory?: (
      _payload: UpdateHistoryPayload,
    ) => Promise<HistoryActionResult>;
    deleteHistory?: (_payload: {
      historyId: string;
    }) => Promise<HistoryActionResult>;
  };

  let {
    isOpen = false,
    date = null,
    currentUsedYen = 0,
    isPlanned = false,
    saving = false,
    errorMessage = null,
    historyErrorMessage = null,
    historyLoading = false,
    historyMutatingId = null,
    histories = [],
    inputYen = $bindable(""),
    inputValue = null,
    memo = $bindable(""),
    previewAfterYen = 0,
    previewRemainingYen = null,
    previewRecommendedYen = null,
    previewError = null,
    close = () => {},
    onCloseAutoFocus = () => {},
    save = () => {},
    retryHistory = async () => ({ kind: "ignored" }),
    updateHistory = async () => ({ kind: "ignored" }),
    deleteHistory = async () => ({ kind: "ignored" }),
  }: Props = $props();

  let dialogTitle = $state<HTMLElement | null>(null);

  function handleOpenChange(open: boolean): void {
    if (!open && !saving) {
      close("cancel");
    }
  }

  function handleOpenAutoFocus(event: Event): void {
    event.preventDefault();
    dialogTitle?.focus();
  }

  function handleCloseAutoFocus(event: Event): void {
    onCloseAutoFocus(event);
  }

  function handleEscapeKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || !saving) {
      return;
    }
    event.preventDefault();
  }

  function preventOutsideDismissal(event: PointerEvent): void {
    event.preventDefault();
  }

  function cancel(): void {
    if (!saving) {
      close("cancel");
    }
  }
</script>

<Dialog.Root open={isOpen} onOpenChange={handleOpenChange}>
  {#if isOpen}
    <Dialog.Content
      class="day-entry-content"
      data-testid="day-entry-modal"
      onOpenAutoFocus={handleOpenAutoFocus}
      onCloseAutoFocus={handleCloseAutoFocus}
      onEscapeKeydown={handleEscapeKeydown}
      onInteractOutside={preventOutsideDismissal}
    >
      <div class="entry-header">
        <span class="entry-icon" aria-hidden="true">
          <ClipboardList size={24} strokeWidth={2.4} />
        </span>
        <div>
          <Dialog.Title
            level={2}
            tabindex={-1}
            bind:ref={dialogTitle}
            class="text-[1.45rem] leading-[1.1] [@media(max-width:760px)]:text-xl"
          >
            日次入力
            {#if date}
              <span class="target-date">対象日: {date}</span>
            {/if}
          </Dialog.Title>
        </div>
      </div>
      {#if isPlanned}
        <p class="planned-note">予定支出として登録されます。</p>
      {/if}

      {#if saving}
        <p class="saving-status" role="status">
          保存中です。処理が完了するまで閉じられません。
        </p>
      {/if}

      {#key date}
        <DayEntryForm
          bind:inputYen
          {inputValue}
          bind:memo
          {saving}
          close={cancel}
          {save}
          {date}
          saveError={errorMessage}
          amountRangeError={previewError}
        >
          {#snippet preview()}
            <DayEntryPreview
              {inputYen}
              addedYen={inputValue}
              {currentUsedYen}
              {previewAfterYen}
              {previewRemainingYen}
              {previewRecommendedYen}
            />
          {/snippet}
        </DayEntryForm>
      {/key}

      <section
        class="history-region"
        aria-labelledby="day-entry-history-heading"
      >
        <HistoryPanel
          {isOpen}
          {date}
          {histories}
          loading={historyLoading}
          errorMessage={historyErrorMessage}
          {historyMutatingId}
          {retryHistory}
          {updateHistory}
          {deleteHistory}
          headingId="day-entry-history-heading"
        />
      </section>
      {#if histories.length > 0}
        <Button
          variant="outline"
          class="hidden min-h-12 [@media(max-width:760px)]:inline-flex"
          disabled={saving}
          onclick={cancel}
        >
          予算画面に戻る
        </Button>
      {/if}
    </Dialog.Content>
  {/if}
</Dialog.Root>
