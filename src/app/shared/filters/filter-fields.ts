import { normalizeIsoDate } from "../utils/date-range.util";

export interface FilterField<T> {
  parse(raw: string | null): T | null;
  format(value: T): string | null;
}

export type FilterSchema = Record<string, FilterField<unknown>>;

export type FilterValues<S extends FilterSchema> = {
  [K in keyof S]: S[K] extends FilterField<infer T> ? T | null : never;
};

export interface QueryParamSource {
  get(name: string): string | null;
}

const ID_PATTERN = /^[1-9]\d{0,14}$/;

export const textField = (): FilterField<string> => ({
  parse: (raw) => raw?.trim() || null,
  format: (value) => value.trim() || null,
});

export const idField = (): FilterField<number> => ({
  parse: (raw) => (raw !== null && ID_PATTERN.test(raw) ? Number(raw) : null),
  format: (value) => String(value),
});

export const booleanField = (): FilterField<boolean> => ({
  parse: (raw) => (raw === "true" ? true : raw === "false" ? false : null),
  format: (value) => String(value),
});

export const dateField = (): FilterField<string> => ({
  parse: (raw) => normalizeIsoDate(raw),
  format: (value) => value,
});

export const enumField = <T extends string>(values: readonly T[]): FilterField<T> => ({
  parse: (raw) => values.find((value) => value === raw) ?? null,
  format: (value) => value,
});

export function emptyFilters<S extends FilterSchema>(schema: S): FilterValues<S> {
  return Object.fromEntries(Object.keys(schema).map((key) => [key, null])) as FilterValues<S>;
}

export function parseFilters<S extends FilterSchema>(
  schema: S,
  source: QueryParamSource,
): FilterValues<S> {
  return Object.fromEntries(
    Object.entries(schema).map(([key, field]) => [key, field.parse(source.get(key))]),
  ) as FilterValues<S>;
}

export function serializeFilters<S extends FilterSchema>(
  schema: S,
  values: FilterValues<S>,
): Record<string, string> {
  const query: Record<string, string> = {};
  for (const [key, field] of Object.entries(schema)) {
    const value = (values as Record<string, unknown>)[key];
    if (value === null || value === undefined) continue;
    const formatted = field.format(value);
    if (formatted !== null) query[key] = formatted;
  }
  return query;
}

export function countActiveFilters<S extends FilterSchema>(
  schema: S,
  values: FilterValues<S>,
  keys: readonly (keyof S)[] = Object.keys(schema),
): number {
  return keys.filter((key) => (values as Record<keyof S, unknown>)[key] != null).length;
}
