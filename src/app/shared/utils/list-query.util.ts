import { HttpParams } from "@angular/common/http";
import { SortState, formatSort } from "./list-sort.util";

export type QueryValue = string | number | boolean | null | undefined;

export interface PageRequest {
  page?: number;
  size?: number;
  sort?: SortState | null;
}

export const DEFAULT_PAGE_SIZE = 20;

export function buildListParams(
  request: PageRequest = {},
  filters: object = {},
): HttpParams {
  let params = new HttpParams()
    .set("page", String(request.page ?? 0))
    .set("size", String(request.size ?? DEFAULT_PAGE_SIZE));
  const sort = formatSort(request.sort);
  if (sort) params = params.set("sort", sort);
  for (const [key, value] of Object.entries(filters) as [string, QueryValue][]) {
    if (value === null || value === undefined || value === "") continue;
    params = params.set(key, String(value));
  }
  return params;
}
