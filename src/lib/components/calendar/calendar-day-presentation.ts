import type { DailyRow } from "#lib/dashboard/controller-types.ts";

export type CalendarStatus =
  | "past"
  | "today"
  | "future"
  | "planned"
  | "recorded"
  | "selected"
  | "disabled";

export type CalendarDayPresentationInput = {
  readonly row: DailyRow;
  readonly today: string;
  readonly selected: boolean;
  readonly disabled: boolean;
};

type CalendarDayPresentation = {
  readonly amountLabel: string;
  readonly accessibleLabel: string;
  readonly isSelected: boolean;
  readonly isDisabled: boolean;
  readonly statuses: readonly CalendarStatus[];
};

export function buildCalendarDayPresentation(
  input: CalendarDayPresentationInput,
): CalendarDayPresentation {
  const temporalLabel =
    input.row.date < input.today
      ? "過去"
      : input.row.date === input.today
        ? "今日"
        : "未来";
  const rowLabelByKind = {
    planned: "予定",
    today: "今日",
  } as const satisfies Record<DailyRow["label"], "今日" | "予定">;
  const rowLabel = rowLabelByKind[input.row.label];
  const amountLabel = `${input.row.usedYen} 円`;
  const accessibleParts = [input.row.date, temporalLabel];
  const statusByTemporal = {
    過去: "past",
    今日: "today",
    未来: "future",
  } as const;
  const statuses: CalendarStatus[] = [statusByTemporal[temporalLabel]];

  if (rowLabel !== temporalLabel) {
    accessibleParts.push(rowLabel);
    statuses.push(rowLabel === "予定" ? "planned" : "today");
  }
  accessibleParts.push(amountLabel);
  if (input.row.isRecorded) {
    accessibleParts.push("入力済み");
    statuses.push("recorded");
  }
  if (input.selected) {
    accessibleParts.push("選択中");
    statuses.push("selected");
  }
  if (input.disabled) {
    accessibleParts.push("操作不可");
    statuses.push("disabled");
  }

  return {
    amountLabel,
    accessibleLabel: accessibleParts.join("、"),
    isSelected: input.selected,
    isDisabled: input.disabled,
    statuses,
  };
}
