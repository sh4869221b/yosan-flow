import { tick } from "svelte";

type SettingsFocusIntent = {
  readonly periodId: string | null;
  readonly source: HTMLElement | null;
};

type FocusTarget = Pick<
  HTMLElement,
  "focus" | "scrollIntoView" | "isConnected"
>;

export function focusInView(element: FocusTarget | null | undefined): void {
  if (!element?.isConnected) return;
  element.focus();
  element.scrollIntoView({ block: "nearest" });
}

// A failed save must not pull focus back from a control the user moved to.
function canRestoreAfterFailure(source: HTMLElement | null): boolean {
  const active = document.activeElement;
  return (
    active === document.body ||
    active === source ||
    active?.matches(":disabled") === true
  );
}

// The submit result is captured before tick. The form may change by the
// time the DOM is ready, so the caller passes its current state separately.
type Submission = {
  intent: SettingsFocusIntent;
  failed: boolean;
  target: FocusTarget | null | undefined;
};

type CurrentForm = {
  selectedPeriodId: string | null;
  visible: boolean;
  disabled: boolean;
  heading: FocusTarget | undefined;
  alert: Pick<Element, "scrollIntoView"> | null | undefined;
};

export function restoreSettingsFocus(
  { intent, failed, target }: Submission,
  { selectedPeriodId, visible, disabled, heading, alert }: CurrentForm,
): void {
  if (!visible || disabled || selectedPeriodId !== intent.periodId) return;
  if (!failed || canRestoreAfterFailure(intent.source)) {
    focusInView(target?.isConnected ? target : heading);
  }
  alert?.scrollIntoView({ block: "nearest" });
}

type SubmissionResult = Omit<Submission, "intent">;

export function settingsFocusResult(
  source: HTMLElement | null,
  failed: boolean,
  invalidTarget: FocusTarget | null | undefined,
  savedTarget: FocusTarget | null | undefined,
): SubmissionResult {
  return {
    failed,
    target:
      invalidTarget === undefined
        ? failed
          ? source
          : savedTarget
        : invalidTarget,
  };
}

export class SettingsFocus {
  #intent = $state.raw<SettingsFocusIntent | null>(null);

  capture(periodId: string | null, form: HTMLFormElement | undefined): void {
    const active = document.activeElement;
    this.#intent = {
      periodId,
      source:
        active instanceof HTMLElement && form?.contains(active) ? active : null,
    };
  }

  clear(): void {
    this.#intent = null;
  }

  settle(
    ownerPeriodId: string | null | undefined,
    waiting: boolean,
    resolve: (source: HTMLElement | null) => SubmissionResult,
    currentForm: () => CurrentForm,
  ): void {
    const intent = this.#intent;
    if (!intent) return;
    if (ownerPeriodId !== intent.periodId) {
      this.clear();
      return;
    }
    if (waiting) return;
    const result = resolve(intent.source);
    if (!result.target && !result.failed) {
      this.clear();
      return;
    }
    void tick().then(() => {
      if (this.#intent !== intent) return;
      this.clear();
      restoreSettingsFocus({ ...result, intent }, currentForm());
    });
  }
}
