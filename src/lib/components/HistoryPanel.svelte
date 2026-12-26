<script lang="ts">
  import { tick } from "svelte";
  import { parseNonNegativeIntegerYenInput } from "#lib/dashboard/yen-input.ts";
  import { Button } from "#lib/components/ui/button/index.ts";
  import { Input } from "#lib/components/ui/input/index.ts";
  import { Label } from "#lib/components/ui/label/index.ts";
  import { Textarea } from "#lib/components/ui/textarea/index.ts";
  import HistoryRow from "./day-entry/HistoryRow.svelte";
  import type {
    HistoryActionResult,
    HistoryItem,
  } from "#lib/dashboard/types.ts";

  type Props = {
    date?: string | null;
    headingId?: string;
    isOpen?: boolean;
    histories?: HistoryItem[];
    loading?: boolean;
    errorMessage?: string | null;
    historyMutatingId?: string | null;
    retryHistory?: (_date: string) => Promise<HistoryActionResult>;
    updateHistory?: (_payload: {
      historyId: string;
      inputYen: number;
      memo: string;
    }) => Promise<HistoryActionResult>;
    deleteHistory?: (_payload: {
      historyId: string;
    }) => Promise<HistoryActionResult>;
  };

  type HistoryOperation = { readonly date: string };
  type EditOperation = HistoryOperation & { readonly historyId: string };
  type DeleteOperation = EditOperation & {
    readonly nextHistoryId: string | null;
    readonly previousHistoryId: string | null;
  };

  let {
    date = null,
    headingId = undefined,
    isOpen = false,
    histories = [],
    loading = false,
    errorMessage = null,
    historyMutatingId = null,
    retryHistory = async () => ({ kind: "ignored" }),
    updateHistory = async () => ({ kind: "ignored" }),
    deleteHistory = async () => ({ kind: "ignored" }),
  }: Props = $props();

  let editingHistoryId = $state<string | null>(null);
  // Recreate the editable copy only when an edit starts. Neither a list
  // refresh nor temporarily hiding the editor during a save owns the draft.
  let editSource = $state.raw<HistoryItem | null>(null);
  const editDraft = $derived.deep({
    inputYen: editSource ? String(editSource.inputYen) : "",
    memo: editSource?.memo ?? "",
  });
  const editInputValue = $derived(
    parseNonNegativeIntegerYenInput(editDraft.inputYen),
  );
  let pendingSaveHistoryId = $state<string | null>(null);
  let editFailureHistoryId = $state<string | null>(null);
  let confirmingDeleteHistoryId = $state<string | null>(null);
  let pendingDeleteHistoryId = $state<string | null>(null);
  let deleteFailureHistoryId = $state<string | null>(null);
  let deleteFailureMessage = $state<string | null>(null);
  let deleteSuccessMessage = $state<string | null>(null);
  let saveSuccessHistoryId = $state<string | null>(null);
  let activeRetry = $state.raw<HistoryOperation | null>(null);
  let activeEdit = $state.raw<EditOperation | null>(null);
  let activeDelete = $state.raw<DeleteOperation | null>(null);
  let historyHeading = $state<HTMLHeadingElement | null>(null);
  let missingEditHeading = $state<HTMLHeadingElement | null>(null);
  let missingDeleteHeading = $state<HTMLHeadingElement | null>(null);
  const historyRows: Record<string, HistoryRow | null> = Object.create(null);

  const openDate = $derived(isOpen ? date : null);
  const retryPending = $derived(loading || activeRetry != null);
  const retryDate = $derived(retryPending ? null : date);
  const missingEdit = $derived(
    isOpen &&
      editingHistoryId != null &&
      !histories.some((history) => history.id === editingHistoryId),
  );
  const missingDelete = $derived(
    isOpen &&
      confirmingDeleteHistoryId != null &&
      pendingDeleteHistoryId == null &&
      activeDelete == null &&
      !histories.some((history) => history.id === confirmingDeleteHistoryId),
  );
  const missingAction = $derived(missingEdit || missingDelete);

  const listError = $derived(
    errorMessage &&
      editFailureHistoryId == null &&
      deleteFailureHistoryId == null,
  );
  const canDelete = $derived(
    historyMutatingId == null &&
      pendingSaveHistoryId == null &&
      editingHistoryId == null &&
      confirmingDeleteHistoryId == null,
  );
  const showRetry = $derived(listError || activeRetry != null);

  function rowState(historyId: string) {
    return {
      isEditing: editingHistoryId === historyId,
      isMutating: historyMutatingId === historyId,
      isSaving: pendingSaveHistoryId === historyId,
      mutationUnavailable:
        historyMutatingId != null && historyMutatingId !== historyId,
      canStartEdit:
        editingHistoryId == null && pendingSaveHistoryId !== historyId,
      canDelete,
      isDeleteConfirming: confirmingDeleteHistoryId === historyId,
      isDeleting: pendingDeleteHistoryId === historyId,
      isSaveSuccessful: saveSuccessHistoryId === historyId,
      deleteError:
        deleteFailureHistoryId === historyId ? deleteFailureMessage : null,
    };
  }

  $effect(() => {
    if (!isOpen) {
      cancelEdit();
      resetDelete();
      activeRetry = null;
    }
    return () => {
      activeEdit = null;
      activeDelete = null;
      activeRetry = null;
    };
  });

  $effect(() => {
    void date;
    cancelEdit();
    resetDelete();
    activeRetry = null;
  });

  $effect.pre(() => {
    if (!missingAction) return;
    const focusedElement = document.activeElement;
    const focusedRow = focusedElement?.closest(".history-panel li");
    if (focusedRow == null) return;
    void tick().then(() => {
      if (!shouldRestoreMissingHistoryFocus(focusedElement)) return;
      const heading = missingEdit ? missingEditHeading : missingDeleteHeading;
      heading?.focus();
    });
  });

  function shouldRestoreMissingHistoryFocus(element: Element | null): boolean {
    return isOpen && element?.isConnected === false;
  }

  async function finishMissingHistory(edit: boolean): Promise<void> {
    if (edit) cancelEdit();
    else resetDelete();
    await tick();
    if (isOpen) historyHeading?.focus();
  }

  export function cancelActiveAction(): boolean {
    if (missingAction) {
      void finishMissingHistory(missingEdit);
      return true;
    }
    const historyId = editingHistoryId ?? confirmingDeleteHistoryId;
    if (historyId == null) return false;
    return historyRows[historyId]?.cancelInlineAction() === true;
  }

  function clearDeleteSuccess(): void {
    deleteSuccessMessage = null;
    saveSuccessHistoryId = null;
  }

  function startEdit(history: HistoryItem): void {
    if (editingHistoryId != null && editingHistoryId !== history.id) {
      return;
    }
    activeEdit = null;
    activeDelete = null;
    confirmingDeleteHistoryId = null;
    deleteFailureHistoryId = null;
    deleteFailureMessage = null;
    clearDeleteSuccess();
    editFailureHistoryId = null;
    editingHistoryId = history.id;
    editSource = history;
  }

  function cancelEdit(): void {
    editingHistoryId = null;
    editSource = null;
    pendingSaveHistoryId = null;
    activeEdit = null;
    editFailureHistoryId = null;
    clearDeleteSuccess();
  }

  function resetDelete(): void {
    confirmingDeleteHistoryId = null;
    pendingDeleteHistoryId = null;
    deleteFailureHistoryId = null;
    deleteFailureMessage = null;
    deleteSuccessMessage = null;
    activeDelete = null;
  }

  function startDelete(history: HistoryItem): void {
    if (historyMutatingId != null || pendingDeleteHistoryId != null) {
      return;
    }
    activeDelete = null;
    confirmingDeleteHistoryId = history.id;
    deleteFailureHistoryId = null;
    deleteFailureMessage = null;
    clearDeleteSuccess();
  }

  function cancelDelete(): void {
    if (pendingDeleteHistoryId != null) {
      return;
    }
    confirmingDeleteHistoryId = null;
    deleteFailureHistoryId = null;
    deleteFailureMessage = null;
    clearDeleteSuccess();
  }

  function ownsOperation(
    operation: HistoryOperation,
    active: HistoryOperation | null,
  ): boolean {
    return active === operation && openDate === operation.date;
  }

  function pendingAfterSettlement(
    pending: string | null,
    historyId: string,
    owned: boolean,
  ): string | null {
    return owned || pending === historyId ? null : pending;
  }

  function settleEdit(historyId: string, result: HistoryActionResult): void {
    activeEdit = null;
    if (result.kind === "failure") {
      editFailureHistoryId = historyId;
      editingHistoryId = historyId;
    } else {
      editSource = null;
      if (result.kind === "success") saveSuccessHistoryId = historyId;
    }
  }

  async function saveEdit(
    historyId: string,
    inputYen: number,
  ): Promise<HistoryActionResult> {
    if (openDate == null) return { kind: "ignored" };
    editFailureHistoryId = null;
    const operation: EditOperation = { date: openDate, historyId };
    activeEdit = operation;
    pendingSaveHistoryId = historyId;
    editingHistoryId = null;
    const result = await updateHistory({
      historyId,
      inputYen,
      memo: editDraft.memo,
    });
    const owned = ownsOperation(operation, activeEdit);
    pendingSaveHistoryId = pendingAfterSettlement(
      pendingSaveHistoryId,
      historyId,
      owned,
    );
    if (!owned) return { kind: "ignored" };
    settleEdit(historyId, result);
    return result;
  }

  function deletedRowFocusTarget(
    operation: DeleteOperation,
  ): HTMLElement | null {
    const editButtons = [
      ...(historyHeading
        ?.closest(".history-panel")
        ?.querySelectorAll<HTMLButtonElement>("[data-history-edit-id]") ?? []),
    ];
    const findEditButton = (
      historyId: string | null,
    ): HTMLButtonElement | null =>
      editButtons.find(
        (button) => button.dataset.historyEditId === historyId,
      ) ?? null;
    return (
      findEditButton(operation.nextHistoryId) ??
      findEditButton(operation.previousHistoryId) ??
      historyHeading
    );
  }

  async function restoreDeletedFocus(
    operation: DeleteOperation,
  ): Promise<void> {
    await tick();
    if (ownsOperation(operation, activeDelete)) {
      deletedRowFocusTarget(operation)?.focus();
    }
  }

  function settleDelete(
    operation: DeleteOperation,
    result: HistoryActionResult,
  ): boolean {
    const historyId = operation.historyId;
    if (result.kind === "failure") {
      if (!histories.some((history) => history.id === historyId)) return true;
      deleteFailureHistoryId = historyId;
      deleteFailureMessage = result.message;
    } else if (result.kind === "success") {
      confirmingDeleteHistoryId = null;
      deleteSuccessMessage = "履歴を削除しました。";
      return !histories.some((history) => history.id === historyId);
    }
    return false;
  }

  function createDeleteOperation(historyId: string): DeleteOperation | null {
    if (openDate == null) return null;
    const historyIndex = histories.findIndex(
      (history) => history.id === historyId,
    );
    if (historyIndex === -1) return null;
    return {
      date: openDate,
      historyId,
      nextHistoryId: historyIdAt(historyIndex + 1),
      previousHistoryId: historyIdAt(historyIndex - 1),
    };
  }

  function historyIdAt(index: number): string | null {
    return histories[index]?.id ?? null;
  }

  async function finishDelete(
    operation: DeleteOperation,
    result: HistoryActionResult,
  ): Promise<void> {
    await tick();
    if (settleDelete(operation, result)) await restoreDeletedFocus(operation);
    if (activeDelete === operation) activeDelete = null;
  }

  async function removeHistory(
    historyId: string,
  ): Promise<HistoryActionResult> {
    const operation = createDeleteOperation(historyId);
    if (!operation) return { kind: "ignored" };
    activeDelete = operation;
    pendingDeleteHistoryId = historyId;
    deleteFailureHistoryId = null;
    deleteFailureMessage = null;
    const result = await deleteHistory({ historyId });
    const owned = ownsOperation(operation, activeDelete);
    pendingDeleteHistoryId = pendingAfterSettlement(
      pendingDeleteHistoryId,
      historyId,
      owned,
    );
    if (!owned) return { kind: "ignored" };
    await finishDelete(operation, result);
    return result;
  }

  async function retry(): Promise<void> {
    if (retryDate == null) return;
    const operation: HistoryOperation = { date: retryDate };
    activeRetry = operation;
    const result = await retryHistory(operation.date);
    if (!ownsOperation(operation, activeRetry)) return;
    activeRetry = null;
    if (result.kind === "success") {
      await tick();
      historyHeading?.focus();
    }
  }
</script>

<section class="history-panel">
  <div class="history-heading">
    <h2 id={headingId} tabindex="-1" bind:this={historyHeading}>履歴表示</h2>
    {#if date}
      <p>対象日: {date}</p>
    {/if}
  </div>
  {#if deleteSuccessMessage}
    <p class="status motion-feedback" role="status">{deleteSuccessMessage}</p>
  {/if}
  {#if missingEdit}
    <div class="missing-history">
      <h3 tabindex="-1" bind:this={missingEditHeading}>
        編集中の履歴は削除されました
      </h3>
      <p>入力途中の内容を確認してから編集を終了してください。</p>
      <div class="missing-history-field">
        <Label for={`missing-history-${editingHistoryId}-amount`}>
          編集中の入力額 (円)
        </Label>
        <Input
          id={`missing-history-${editingHistoryId}-amount`}
          type="text"
          readonly
          value={editDraft.inputYen}
        />
      </div>
      <div class="missing-history-field">
        <Label for={`missing-history-${editingHistoryId}-memo`}>
          編集中のメモ
        </Label>
        <Textarea
          id={`missing-history-${editingHistoryId}-memo`}
          readonly
          rows={2}
          value={editDraft.memo}
        />
      </div>
      <Button
        variant="outline"
        class="justify-self-start aria-disabled:cursor-wait"
        type="button"
        onclick={() => void finishMissingHistory(true)}
      >
        編集を終了
      </Button>
    </div>
  {/if}
  {#if missingDelete}
    <div class="missing-history">
      <h3 tabindex="-1" bind:this={missingDeleteHeading}>
        削除を確認していた履歴は削除されました
      </h3>
      <Button
        variant="outline"
        class="justify-self-start aria-disabled:cursor-wait"
        type="button"
        onclick={() => void finishMissingHistory(false)}
      >
        削除確認を終了
      </Button>
    </div>
  {/if}
  {#if loading}
    <p class="status" role="status">履歴を読み込み中...</p>
  {:else if listError}
    <p class="error-message" role="alert">{errorMessage}</p>
  {:else if histories.length === 0}
    <div class="empty-history">
      <p>履歴はまだありません。</p>
    </div>
  {/if}
  {#if histories.length > 0}
    <ul>
      {#each histories as history (history.id)}
        <HistoryRow
          bind:this={historyRows[history.id]}
          {history}
          {...rowState(history.id)}
          bind:editInputYen={editDraft.inputYen}
          {editInputValue}
          bind:editMemo={editDraft.memo}
          onStartEdit={startEdit}
          onCancelEdit={cancelEdit}
          onStartDelete={startDelete}
          onCancelDelete={cancelDelete}
          onSaveEdit={saveEdit}
          onDelete={removeHistory}
        />
      {/each}
    </ul>
  {/if}
  {#if showRetry}
    <Button
      variant="outline"
      class="justify-self-start aria-disabled:cursor-wait"
      type="button"
      aria-disabled={retryPending}
      onclick={retry}
    >
      {activeRetry != null ? "再試行中..." : "履歴を再試行"}
    </Button>
  {/if}
</section>

<style>
  .missing-history,
  .missing-history-field {
    display: grid;
    gap: 0.5rem;
  }

  .missing-history h3 {
    font-size: 1rem;
    font-weight: 700;
  }

  .history-panel {
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    display: grid;
    gap: 0.9rem;
    padding: 1rem;
  }

  .history-heading {
    align-items: baseline;
    display: flex;
    gap: 0.75rem;
    justify-content: space-between;
  }

  h2 {
    color: var(--foreground);
    font-size: 1rem;
    font-weight: 700;
    letter-spacing: 0;
    margin: 0;
  }

  p {
    margin: 0;
  }

  .history-heading p,
  .status {
    color: var(--muted-foreground);
    font-size: 0.84rem;
  }

  .empty-history {
    align-content: center;
    background: #fffaf0;
    border: 1px dashed var(--border);
    border-radius: var(--radius-lg);
    display: grid;
    gap: 0.35rem;
    min-height: 13rem;
    padding: 1rem;
    text-align: center;
  }

  .empty-history p {
    color: var(--foreground);
    font-weight: 900;
  }

  .error-message {
    background: var(--destructive-subtle);
    border: 1px solid var(--destructive-border);
    border-radius: var(--radius-lg);
    color: var(--destructive);
    font-weight: 800;
    padding: 0.75rem 0.85rem;
  }

  ul {
    display: grid;
    gap: 0.65rem;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  @media (max-width: 760px) {
    .history-panel {
      padding: 0.8rem;
    }

    .history-heading {
      align-items: flex-start;
      display: grid;
      gap: 0.25rem;
    }

    .empty-history {
      min-height: 5.5rem;
      text-align: left;
    }
  }
</style>
