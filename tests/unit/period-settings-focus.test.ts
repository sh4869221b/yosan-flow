import { afterEach, describe, expect, it, vi } from "vitest";
import { tick } from "svelte";
import {
  restoreSettingsFocus,
  SettingsFocus,
} from "#lib/components/dashboard/period-settings-focus.svelte.ts";

function focusTarget() {
  return { focus: vi.fn(), scrollIntoView: vi.fn(), isConnected: true };
}

function fixture() {
  const intent = { periodId: "original", source: null };
  const target = focusTarget();
  const form = {
    selectedPeriodId: intent.periodId,
    visible: true,
    disabled: false,
    heading: focusTarget(),
    alert: { scrollIntoView: vi.fn() },
  };
  return { submission: { intent, target, failed: false }, form };
}

describe("period settings focus after DOM updates", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    { selectedPeriodId: "another" },
    { selectedPeriodId: null },
    { visible: false },
    { disabled: true },
  ])("discards a stale completion without scrolling: %j", (change) => {
    const { submission, form } = fixture();
    restoreSettingsFocus(submission, { ...form, ...change });
    expect(submission.target.focus).not.toHaveBeenCalled();
    expect(form.heading.focus).not.toHaveBeenCalled();
    expect(form.alert.scrollIntoView).not.toHaveBeenCalled();
  });

  it("defers focus until the submission finishes", async () => {
    const { submission, form } = fixture();
    const focus = new SettingsFocus();
    const resolve = vi.fn(() => ({ target: submission.target, failed: false }));
    vi.stubGlobal("HTMLElement", class {});
    vi.stubGlobal("document", { activeElement: null });

    focus.capture(form.selectedPeriodId, undefined);
    focus.settle(form.selectedPeriodId, true, resolve, () => form);
    expect(resolve).not.toHaveBeenCalled();

    focus.settle(form.selectedPeriodId, false, resolve, () => form);
    await tick();
    expect(submission.target.focus).toHaveBeenCalledOnce();
  });

  it("discards a scheduled focus when another submission replaces it", async () => {
    const { submission, form } = fixture();
    const nextTarget = focusTarget();
    const focus = new SettingsFocus();
    vi.stubGlobal("HTMLElement", class {});
    vi.stubGlobal("document", { activeElement: null });

    focus.capture(form.selectedPeriodId, undefined);
    focus.settle(
      form.selectedPeriodId,
      false,
      () => ({ target: submission.target, failed: false }),
      () => form,
    );
    focus.capture(form.selectedPeriodId, undefined);
    focus.settle(
      form.selectedPeriodId,
      false,
      () => ({ target: nextTarget, failed: false }),
      () => form,
    );
    await tick();

    expect(submission.target.focus).not.toHaveBeenCalled();
    expect(nextTarget.focus).toHaveBeenCalledOnce();
  });

  it("uses the live heading if the original target was detached", () => {
    const { submission, form } = fixture();
    submission.target.isConnected = false;
    restoreSettingsFocus(submission, form);
    expect(submission.target.focus).not.toHaveBeenCalled();
    expect(form.heading.focus).toHaveBeenCalledOnce();
    expect(form.heading.scrollIntoView).toHaveBeenCalledWith({
      block: "nearest",
    });
  });

  it.each([true, false])(
    "respects a new active control after a failed save (disabled=%s)",
    (disabled) => {
      const { submission, form } = fixture();
      vi.stubGlobal("document", {
        body: {},
        activeElement: {
          matches: (selector: string) => selector === ":disabled" && disabled,
        },
      });
      restoreSettingsFocus({ ...submission, failed: true, target: null }, form);
      expect(form.heading.focus).toHaveBeenCalledTimes(disabled ? 1 : 0);
      expect(form.alert.scrollIntoView).toHaveBeenCalledWith({
        block: "nearest",
      });
    },
  );
});
