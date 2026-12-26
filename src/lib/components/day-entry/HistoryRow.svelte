<script lang="ts" module>
  const historyDateTimeFormatter = new Intl.DateTimeFormat("ja-JP", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Asia/Tokyo",
  });
</script>

<script lang="ts">
  import Pencil from "@lucide/svelte/icons/pencil";
  import Save from "@lucide/svelte/icons/save";
  import Trash2 from "@lucide/svelte/icons/trash";
  import X from "@lucide/svelte/icons/x";
  import { getAbortSignal, tick } from "svelte";
  import { Button } from "#lib/components/ui/button/index.ts";
  import { Input } from "#lib/components/ui/input/index.ts";
  import { Label } from "#lib/components/ui/label/index.ts";
  import { Textarea } from "#lib/components/ui/textarea/index.ts";
  import type {
    HistoryActionResult,
    HistoryItem,
  } from "#lib/dashboard/types.ts";

  const AMOUNT_ERROR = "入力額は 0 以上の整数で入力してください。";

  type EditFocusTarget = "amount" | "memo" | "save";

  type Props = {
    history: HistoryItem;
    isEditing?: boolean;
    isMutating?: boolean;
    isSaving?: boolean;
    mutationUnavailable?: boolean;
    canStartEdit?: boolean;
    canDelete?: boolean;
    isDeleteConfirming?: boolean;
    isDeleting?: boolean;
    isSaveSuccessful?: boolean;
    deleteError?: string | null;
    editInputYen?: string;
    editInputValue?: number | null;
    editMemo?: string;
    onStartEdit?: (_history: HistoryItem) => void;
    onCancelEdit?: () => void;
    onStartDelete?: (_history: HistoryItem) => void;
    onCancelDelete?: () => void;
    onSaveEdit?: (
      _historyId: string,
      _inputYen: number,
    ) => Promise<HistoryActionResult>;
    onDelete?: (_historyId: string) => Promise<HistoryActionResult>;
  };

  let {
    history,
    isEditing = false,
    isMutating = false,
    isSaving = false,
    mutationUnavailable = false,
    canStartEdit = true,
    canDelete = true,
    isDeleteConfirming = false,
    isDeleting = false,
    isSaveSuccessful = false,
    deleteError = null,
    editInputYen = $bindable(""),
    editInputValue = null,
    editMemo = $bindable(""),
    onStartEdit = () => {},
    onCancelEdit = () => {},
    onStartDelete = () => {},
    onCancelDelete = () => {},
    onSaveEdit = async () => ({ kind: "ignored" }),
    onDelete = async () => ({ kind: "ignored" }),
  }: Props = $props();

  let amountInput = $state<HTMLInputElement | null>(null);
  let memoInput = $state<HTMLTextAreaElement | null>(null);
  let editButton = $state<HTMLButtonElement | null>(null);
  let saveButton = $state<HTMLButtonElement | null>(null);
  let deleteButton = $state<HTMLButtonElement | null>(null);
  let deleteCancelButton = $state<HTMLButtonElement | null>(null);
  let focusedEditElement = $state<HTMLElement | null>(null);
  let focusedEditTarget = $state<EditFocusTarget | null>(null);
  let pendingInteraction = $state<((_event: Event) => void) | null>(null);
  let inputError = $state<string | null>(null);
  let saveError = $state<string | null>(null);
  let submitting = $state(false);
  let deleting = $state(false);
  let shouldFocusAmount = $state(false);
  let shouldFocusDeleteCancel = $state(false);

  const historyEditPending = $derived(isMutating || isSaving);
  const isPending = $derived(submitting || historyEditPending);
  const saveUnavailable = $derived(isPending || mutationUnavailable);
  const isDeletePending = $derived(deleting || isDeleting);
  const createdAt = $derived(new Date(history.createdAt));
  const createdAtLabel = $derived(
    Number.isFinite(createdAt.getTime())
      ? historyDateTimeFormatter.format(createdAt)
      : null,
  );

  $effect(() => {
    if (!isEditing || !shouldFocusAmount) {
      return;
    }
    void tick().then(() => {
      if (isEditing && shouldFocusAmount && !submitting) {
        shouldFocusAmount = false;
        amountInput?.focus();
      }
    });
  });

  $effect(() => {
    if (!pendingInteraction || !(isEditing || historyEditPending)) return;
    // Abort all three capture listeners when the operation or row goes away.
    const options = { capture: true, signal: getAbortSignal() };
    window.addEventListener("focusin", pendingInteraction, options);
    window.addEventListener("pointerdown", pendingInteraction, options);
    window.addEventListener("input", pendingInteraction, options);
  });

  $effect(() => {
    if (!isDeleteConfirming || !shouldFocusDeleteCancel) {
      return;
    }
    void tick().then(() => {
      if (isDeleteConfirming && shouldFocusDeleteCancel && !isDeletePending) {
        shouldFocusDeleteCancel = false;
        deleteCancelButton?.focus();
      }
    });
  });

  function handleStartEdit(): void {
    shouldFocusAmount = true;
    inputError = null;
    saveError = null;
    onStartEdit(history);
  }

  function handleStartDelete(): void {
    shouldFocusDeleteCancel = true;
    inputError = null;
    saveError = null;
    onStartDelete(history);
  }

  async function handleCancelDelete(): Promise<void> {
    if (isDeletePending) {
      return;
    }
    shouldFocusDeleteCancel = false;
    onCancelDelete();
    await tick();
    deleteButton?.focus();
  }

  async function handleConfirmDelete(): Promise<void> {
    if (isDeletePending) {
      return;
    }
    deleting = true;
    await onDelete(history.id);
    deleting = false;
  }

  function handleDeleteKeydown(event: KeyboardEvent): void {
    if (event.key !== "Escape" || isDeletePending) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    void handleCancelDelete();
  }

  async function handleCancelEdit(): Promise<void> {
    inputError = null;
    saveError = null;
    onCancelEdit();
    await tick();
    editButton?.focus();
  }

  function captureEditFocus(
    target: EditFocusTarget,
    element: EventTarget | null,
  ): void {
    focusedEditTarget = target;
    focusedEditElement = element instanceof HTMLElement ? element : null;
  }

  $effect(() => {
    if (editInputValue != null) inputError = null;
  });

  function restoreFailureFocus(
    submitFocusElement: Element | null,
    submitFocusTarget: EditFocusTarget,
    focusMovedWhilePending: boolean,
  ): void {
    if (submitFocusElement?.isConnected || focusMovedWhilePending) {
      return;
    }
    const targets = { amount: amountInput, memo: memoInput, save: saveButton };
    targets[submitFocusTarget]?.focus();
  }

  async function handleSaveEdit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (saveUnavailable) {
      return;
    }
    const parsed = editInputValue;
    if (parsed == null) {
      inputError = AMOUNT_ERROR;
      await tick();
      amountInput?.focus();
      return;
    }
    inputError = null;
    saveError = null;
    const submitFocusElement = focusedEditElement;
    const submitFocusTarget = focusedEditTarget;
    let focusMovedWhilePending = false;
    const trackPendingInteraction = (pendingEvent: Event): void => {
      if (pendingEvent.target !== submitFocusElement) {
        focusMovedWhilePending = true;
      }
    };
    submitting = true;
    let result: HistoryActionResult;
    try {
      const resultPromise = onSaveEdit(history.id, parsed);
      await tick();
      pendingInteraction = trackPendingInteraction;
      result = await resultPromise;
    } finally {
      pendingInteraction = null;
      submitting = false;
    }
    await settleSaveFocus(
      result,
      submitFocusElement,
      submitFocusTarget,
      focusMovedWhilePending,
    );
  }

  async function settleSaveFocus(
    result: HistoryActionResult,
    submitFocusElement: Element | null,
    submitFocusTarget: EditFocusTarget | null,
    focusMovedWhilePending: boolean,
  ): Promise<void> {
    if (result.kind === "success") {
      await tick();
      editButton?.focus();
    } else if (result.kind === "failure") {
      saveError = result.message;
      await tick();
      if (submitFocusTarget == null) return;
      restoreFailureFocus(
        submitFocusElement,
        submitFocusTarget,
        focusMovedWhilePending,
      );
    }
  }

  function handleEditKeydown(event: KeyboardEvent): void {
    if (event.key !== "Escape" || isPending) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    void handleCancelEdit();
  }
</script>

{#snippet deleteConfirmation()}
  <div class="delete-confirmation">
    <p>
      「{history.operationType === "add" ? "追加" : "調整"}
      {history.inputYen} 円」を削除しますか？
    </p>
    <div class="delete-actions">
      <Button
        bind:ref={deleteCancelButton}
        variant="outline"
        type="button"
        onclick={handleCancelDelete}
        aria-disabled={isDeletePending}
        onkeydown={handleDeleteKeydown}
      >
        取消
      </Button>
      <Button
        variant="destructive"
        type="button"
        onclick={() => void handleConfirmDelete()}
        aria-disabled={isDeletePending}
        onkeydown={handleDeleteKeydown}
      >
        {isDeletePending ? "削除中..." : "削除を確定"}
      </Button>
    </div>
    {#if isDeletePending}
      <p class="edit-status" role="status">履歴を削除中です。</p>
    {/if}
    {#if deleteError}
      <p class="error-message" role="alert">{deleteError}</p>
    {/if}
  </div>
{/snippet}

{#snippet editForm()}
  <form class="inline-edit" onsubmit={handleSaveEdit}>
    <div class="edit-field">
      <Label for={`history-edit-${history.id}-amount`}>入力額 (円)</Label>
      <Input
        id={`history-edit-${history.id}-amount`}
        type="text"
        inputmode="numeric"
        bind:ref={amountInput}
        bind:value={editInputYen}
        aria-invalid={inputError != null}
        aria-describedby={inputError
          ? `history-edit-${history.id}-amount-error`
          : undefined}
        disabled={isPending}
        oninput={() => (saveError = null)}
        onfocus={(event) => captureEditFocus("amount", event.currentTarget)}
        onkeydown={handleEditKeydown}
      />
    </div>
    {#if inputError}
      <p
        id={`history-edit-${history.id}-amount-error`}
        class="error-message"
        role="alert"
      >
        {inputError}
      </p>
    {/if}
    <div class="edit-field">
      <Label for={`history-edit-${history.id}-memo`}>メモ</Label>
      <Textarea
        id={`history-edit-${history.id}-memo`}
        rows={2}
        bind:ref={memoInput}
        bind:value={editMemo}
        disabled={isPending}
        oninput={() => (saveError = null)}
        onfocus={(event) => captureEditFocus("memo", event.currentTarget)}
        onkeydown={handleEditKeydown}
      />
    </div>
    <div class="edit-actions">
      <Button
        bind:ref={saveButton}
        type="submit"
        disabled={saveUnavailable}
        onfocus={(event) => captureEditFocus("save", event.currentTarget)}
        onkeydown={handleEditKeydown}
      >
        <Save size={16} strokeWidth={2.4} aria-hidden="true" />
        {isPending ? "保存中..." : "保存"}
      </Button>
      <Button
        variant="outline"
        type="button"
        onclick={handleCancelEdit}
        disabled={isPending}
        onkeydown={handleEditKeydown}
      >
        <X size={16} strokeWidth={2.4} aria-hidden="true" />
        キャンセル
      </Button>
    </div>
    {#if isPending}
      <p class="edit-status" role="status">履歴を更新中です。</p>
    {:else if mutationUnavailable}
      <p class="edit-status" role="status">別の履歴を更新中です。</p>
    {/if}
    {#if saveError}
      <p class="error-message" role="alert">{saveError}</p>
    {/if}
  </form>
{/snippet}

<li class={{ editing: isEditing }}>
  <div class="history-row-header">
    <div class="history-meta">
      <strong>{history.operationType === "add" ? "追加" : "調整"}</strong>
      {#if createdAtLabel}
        <time datetime={history.createdAt}>{createdAtLabel}</time>
      {:else}
        <span class="unknown-time">日時不明</span>
      {/if}
    </div>
    <div class="row-actions" aria-label="履歴操作">
      <Button
        bind:ref={editButton}
        variant="outline"
        type="button"
        data-history-edit-id={history.id}
        onclick={handleStartEdit}
        disabled={!canStartEdit}
      >
        <Pencil size={16} strokeWidth={2.4} aria-hidden="true" />
        編集
      </Button>
      <Button
        bind:ref={deleteButton}
        variant="outline"
        class="border-destructive-border text-destructive hover:bg-destructive-subtle hover:text-destructive"
        type="button"
        onclick={handleStartDelete}
        disabled={!canDelete || isDeleteConfirming}
      >
        <Trash2 size={16} strokeWidth={2.4} aria-hidden="true" />
        削除
      </Button>
    </div>
  </div>
  {#if isDeleteConfirming}
    {@render deleteConfirmation()}
  {/if}
  {#if isEditing}
    {@render editForm()}
  {:else}
    <p class="history-input">
      <span>入力</span>
      <strong>{history.inputYen} 円</strong>
    </p>
    <dl class="history-change">
      <div>
        <dt>変更前</dt>
        <dd>{history.beforeTotalYen} 円</dd>
      </div>
      <div>
        <dt>変更後</dt>
        <dd>{history.afterTotalYen} 円</dd>
      </div>
    </dl>
    {#if history.memo}
      <p class="history-memo"><span>メモ</span>{history.memo}</p>
    {/if}
    {#if isPending}
      <p class="edit-status" role="status">履歴を更新中です。</p>
    {:else if isSaveSuccessful}
      <p class="edit-status motion-feedback" role="status">
        履歴を更新しました。
      </p>
    {/if}
  {/if}
</li>

<style>
  li {
    background: #fffaf0;
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    display: grid;
    gap: 0.35rem;
    padding: 0.75rem;
  }

  .history-row-header {
    align-items: baseline;
    display: flex;
    gap: 0.75rem;
    justify-content: space-between;
  }

  .history-meta {
    align-items: baseline;
    display: flex;
    gap: 0.75rem;
    min-width: 0;
  }

  strong {
    color: #397d3d;
  }

  .history-input {
    align-items: baseline;
    display: flex;
    gap: 0.5rem;
  }

  .history-input span,
  dt,
  .history-memo span {
    color: var(--muted-foreground);
    font-size: 0.78rem;
    font-weight: 800;
  }

  .history-change {
    display: flex;
    gap: 1rem;
    margin: 0;
  }

  .history-change div {
    align-items: baseline;
    display: flex;
    gap: 0.35rem;
  }

  dd {
    color: var(--foreground);
    font-weight: 800;
    margin: 0;
  }

  .history-memo {
    overflow-wrap: anywhere;
  }

  .history-memo span {
    display: block;
    margin-bottom: 0.15rem;
  }

  .delete-confirmation {
    background: var(--destructive-subtle);
    border: 1px solid var(--destructive-border);
    border-radius: var(--radius-md);
    display: grid;
    gap: 0.5rem;
    padding: 0.75rem;
  }

  .delete-confirmation p {
    margin: 0;
  }

  .delete-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .error-message {
    color: var(--destructive);
    font-weight: 800;
  }

  .edit-status {
    color: var(--success);
    font-weight: 800;
  }

  .row-actions,
  .edit-actions {
    display: flex;
    gap: 0.45rem;
  }

  .inline-edit {
    display: grid;
    gap: 0.7rem;
  }

  .edit-field {
    display: grid;
    gap: 0.35rem;
  }

  li.editing {
    background: #f2fbf0;
    border-color: #b8d8af;
  }

  p,
  time,
  .unknown-time {
    color: var(--muted-foreground);
    font-size: 0.84rem;
  }

  p {
    margin: 0;
  }

  @media (max-width: 760px) {
    .history-row-header,
    .history-meta,
    .history-change,
    .history-change div,
    .row-actions,
    .edit-actions,
    .delete-actions {
      align-items: stretch;
      display: grid;
      gap: 0.45rem;
    }
  }
</style>
