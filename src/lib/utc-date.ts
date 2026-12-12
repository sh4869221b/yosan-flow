export const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;
export const dayOfMonthLabels: readonly string[] = Array.from(
  { length: 31 },
  (_, index) => String(index + 1).padStart(2, "0"),
);

export function toDateValue(date: string): number {
  return Date.parse(`${date}T00:00:00.000Z`);
}

export function fromDateValue(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return fromDateValue(toDateValue(date) + days * MILLISECONDS_PER_DAY);
}
