import { FuelLevel } from "@core/services/service-order.service";

export const FUEL_LEVEL_LABELS: Record<FuelLevel, string> = {
  EMPTY: "Vazio",
  QUARTER: "1/4",
  HALF: "1/2",
  THREE_QUARTERS: "3/4",
  FULL: "Cheio",
};

export const FUEL_LEVEL_OPTIONS = Object.entries(FUEL_LEVEL_LABELS).map(([value, label]) => ({ value, label }));

export function localDateTime(date: Date | null): string | null {
  if (!date) return null;
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
