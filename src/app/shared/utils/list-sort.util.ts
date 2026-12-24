export type SortDirection = "asc" | "desc";

export interface SortState {
  field: string;
  direction: SortDirection;
}

export interface TableSortEvent {
  sortField?: string | string[] | null;
  sortOrder?: number | null;
}

export function parseSort(
  value: string | null | undefined,
  allowed: readonly string[],
): SortState | null {
  if (!value) return null;
  const [field, direction = "asc", ...extra] = value.split(",");
  if (extra.length > 0 || !allowed.includes(field)) return null;
  if (direction !== "asc" && direction !== "desc") return null;
  return { field, direction };
}

export function formatSort(sort: SortState | null | undefined): string | null {
  return sort ? `${sort.field},${sort.direction}` : null;
}

export function sameSort(
  a: SortState | null | undefined,
  b: SortState | null | undefined,
): boolean {
  return (a?.field ?? null) === (b?.field ?? null) && (a?.direction ?? null) === (b?.direction ?? null);
}

export function sortFromTableEvent(
  event: TableSortEvent,
  allowed: readonly string[],
): SortState | null {
  if (typeof event.sortField !== "string") return null;
  if (!allowed.includes(event.sortField)) return null;
  return { field: event.sortField, direction: event.sortOrder === -1 ? "desc" : "asc" };
}

export function tableSortOrder(sort: SortState | null | undefined): 1 | -1 {
  return sort?.direction === "desc" ? -1 : 1;
}
