export type SettingsFocusIntent = {
  readonly periodId: string | null;
  readonly source: HTMLElement | null;
};

export function captureSettingsFocus(
  periodId: string | null,
  form: HTMLFormElement | undefined,
): SettingsFocusIntent {
  const active = document.activeElement;
  return {
    periodId,
    source:
      active instanceof HTMLElement && form?.contains(active) ? active : null,
  };
}

type FocusTarget = Pick<
  HTMLElement,
  "focus" | "scrollIntoView" | "isConnected"
>;

export function focusInView(element: FocusTarget | null | undefined): void {
  element?.focus();
  element?.scrollIntoView({ block: "nearest" });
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
