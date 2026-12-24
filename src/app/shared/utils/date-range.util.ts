import {
  PeriodPresetId,
  findPreset,
  parseIsoDate,
  periodForPreset,
  toIsoDate,
} from "./revenue-period.util";

export interface DateRange {
  from: string | null;
  to: string | null;
}

export const EMPTY_DATE_RANGE: DateRange = { from: null, to: null };

export const RANGE_START_AFTER_END_MESSAGE =
  "A data inicial não pode ser posterior à data final";

export function normalizeIsoDate(value: string | null | undefined): string | null {
  return parseIsoDate(value) ? (value as string) : null;
}

export function isRangeEmpty(range: DateRange): boolean {
  return range.from === null && range.to === null;
}

export function isRangeInverted(range: DateRange): boolean {
  return range.from !== null && range.to !== null && range.from > range.to;
}

export function sameRange(a: DateRange, b: DateRange): boolean {
  return a.from === b.from && a.to === b.to;
}

export function formatDisplayDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

export function describeRange(range: DateRange): string {
  if (range.from !== null && range.to !== null) {
    return `${formatDisplayDate(range.from)} – ${formatDisplayDate(range.to)}`;
  }
  if (range.from !== null) return `a partir de ${formatDisplayDate(range.from)}`;
  if (range.to !== null) return `até ${formatDisplayDate(range.to)}`;
  return "";
}

export function rangeForPreset(id: PeriodPresetId, now: Date = new Date()): DateRange {
  const { startDate, endDate } = periodForPreset(id, now);
  return { from: startDate, to: endDate };
}

export function presetOfRange(
  range: DateRange,
  now: Date = new Date(),
): PeriodPresetId | null {
  if (range.from === null || range.to === null) return null;
  return findPreset({ startDate: range.from, endDate: range.to }, now);
}

export function dateFromIso(value: string | null): Date | null {
  return parseIsoDate(value);
}

export function isoFromDate(date: Date | null): string | null {
  return date ? toIsoDate(date) : null;
}
