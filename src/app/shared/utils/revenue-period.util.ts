export interface RevenuePeriod {
  startDate: string;
  endDate: string;
}

export type PeriodPresetId = "today" | "last7Days" | "thisMonth" | "lastMonth";

export interface PeriodPreset {
  id: PeriodPresetId;
  label: string;
}

export const PERIOD_PRESETS: readonly PeriodPreset[] = [
  { id: "today", label: "Hoje" },
  { id: "last7Days", label: "Últimos 7 dias" },
  { id: "thisMonth", label: "Este mês" },
  { id: "lastMonth", label: "Mês passado" },
];

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (value: number, size = 2): string =>
  String(value).padStart(size, "0");

export function toIsoDate(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayInBrasilia(now = new Date()): Date {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const day = Number(parts.find((part) => part.type === "day")?.value);
  return new Date(year, month - 1, day);
}

export function parseIsoDate(value: string | null | undefined): Date | null {
  const match = ISO_DATE.exec(value ?? "");
  if (!match) return null;
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  );
  return toIsoDate(date) === value ? date : null;
}

export function parsePeriod(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
): RevenuePeriod | null {
  if (!parseIsoDate(startDate) || !parseIsoDate(endDate)) return null;
  return { startDate: startDate as string, endDate: endDate as string };
}

export function isStartAfterEnd(period: RevenuePeriod): boolean {
  return period.startDate > period.endDate;
}

export function samePeriod(
  a: RevenuePeriod | null,
  b: RevenuePeriod | null,
): boolean {
  return !!a && !!b && a.startDate === b.startDate && a.endDate === b.endDate;
}

const periodBetween = (start: Date, end: Date): RevenuePeriod => ({
  startDate: toIsoDate(start),
  endDate: toIsoDate(end),
});

const calendarDay = (date: Date): number =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;

export function previousPeriod(period: RevenuePeriod): RevenuePeriod {
  const start = parseIsoDate(period.startDate) as Date;
  const end = parseIsoDate(period.endDate) as Date;
  const days = calendarDay(end) - calendarDay(start) + 1;
  const year = start.getFullYear();
  const month = start.getMonth();
  const day = start.getDate();
  if (day === 1 && period.endDate === toIsoDate(new Date(year, month + 1, 0))) {
    return periodBetween(new Date(year, month - 1, 1), new Date(year, month, 0));
  }
  return periodBetween(
    new Date(year, month, day - days),
    new Date(year, month, day - 1),
  );
}

export interface RevenueComparisonPeriod {
  previous: RevenuePeriod | null;
  inProgress: boolean;
  truncated: boolean;
}

export function comparisonPeriod(
  period: RevenuePeriod,
  today = todayInBrasilia(),
): RevenueComparisonPeriod {
  const todayIso = toIsoDate(today);
  const inProgress = period.endDate > todayIso;
  if (period.startDate > todayIso) {
    return { previous: null, inProgress, truncated: false };
  }

  const previous = previousPeriod(period);
  if (!inProgress) return { previous, inProgress, truncated: false };

  const start = parseIsoDate(period.startDate) as Date;
  const previousStart = parseIsoDate(previous.startDate) as Date;
  const elapsedDays = calendarDay(today) - calendarDay(start);
  const endDate = toIsoDate(new Date(
    previousStart.getFullYear(),
    previousStart.getMonth(),
    previousStart.getDate() + elapsedDays,
  ));
  const truncated = endDate < previous.endDate;
  return {
    previous: truncated ? { ...previous, endDate } : previous,
    inProgress,
    truncated,
  };
}

export function periodForPreset(
  id: PeriodPresetId,
  now: Date = todayInBrasilia(),
): RevenuePeriod {
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();
  switch (id) {
    case "today":
      return periodBetween(
        new Date(year, month, day),
        new Date(year, month, day),
      );
    case "last7Days":
      return periodBetween(
        new Date(year, month, day - 6),
        new Date(year, month, day),
      );
    case "thisMonth":
      return periodBetween(
        new Date(year, month, 1),
        new Date(year, month + 1, 0),
      );
    case "lastMonth":
      return periodBetween(
        new Date(year, month - 1, 1),
        new Date(year, month, 0),
      );
  }
}

export function currentMonthPeriod(now: Date = todayInBrasilia()): RevenuePeriod {
  return periodForPreset("thisMonth", now);
}

export function findPreset(
  period: RevenuePeriod | null,
  now: Date = todayInBrasilia(),
): PeriodPresetId | null {
  return (
    PERIOD_PRESETS.find((preset) =>
      samePeriod(period, periodForPreset(preset.id, now)),
    )?.id ?? null
  );
}
