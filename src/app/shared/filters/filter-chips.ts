import { DateRange, describeRange, isRangeEmpty } from "../utils/date-range.util";

export interface ActiveFilterChip<K extends string = string> {
  id: string;
  label: string;
  keys: readonly K[];
}

export function valueChip<K extends string>(
  key: K,
  title: string,
  value: string | null | undefined,
): ActiveFilterChip<K> | null {
  return value ? { id: key, label: `${title}: ${value}`, keys: [key] } : null;
}

export function periodChip<K extends string>(
  title: string,
  range: DateRange,
  fromKey: K,
  toKey: K,
): ActiveFilterChip<K> | null {
  if (isRangeEmpty(range)) return null;
  return {
    id: `${fromKey}-${toKey}`,
    label: `${title}: ${describeRange(range)}`,
    keys: [fromKey, toKey],
  };
}

export function presentChips<K extends string>(
  chips: readonly (ActiveFilterChip<K> | null)[],
): ActiveFilterChip<K>[] {
  return chips.filter((chip): chip is ActiveFilterChip<K> => chip !== null);
}
