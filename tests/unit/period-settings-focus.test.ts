import { afterEach, describe, expect, it, vi } from "vitest";
import { restoreSettingsFocus } from "#lib/components/dashboard/period-settings-focus.ts";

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
