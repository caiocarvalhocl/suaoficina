import { Signal, WritableSignal, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute, ParamMap, Router } from "@angular/router";
import { Observable, ReplaySubject, distinctUntilChanged, map } from "rxjs";
import { DEFAULT_PAGE_SIZE } from "../utils/list-query.util";
import { SortState, formatSort, parseSort } from "../utils/list-sort.util";
import {
  FilterSchema,
  FilterValues,
  emptyFilters,
  parseFilters,
  serializeFilters,
} from "./filter-fields";

export const MAX_PAGE_SIZE = 100;

export interface ListState<F> {
  filters: F;
  page: number;
  size: number;
  sort: SortState;
  view?: string;
}

export interface UrlListStateConfig<S extends FilterSchema> {
  schema: S;
  sortable: readonly string[];
  defaultSort: SortState;
  defaultSize?: number;
  views?: readonly string[];
  normalize?: (filters: FilterValues<S>) => FilterValues<S>;
}

export interface NavigationOptions {
  replaceUrl?: boolean;
}

function nonNegativeInteger(raw: string | null): number | null {
  return raw !== null && /^\d{1,9}$/.test(raw) ? Number(raw) : null;
}

export class UrlListState<S extends FilterSchema> {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly defaultSize: number;
  private readonly changesSubject = new ReplaySubject<ListState<FilterValues<S>>>(1);
  private readonly current: WritableSignal<ListState<FilterValues<S>>>;
  private target: ListState<FilterValues<S>> | null = null;

  readonly state: Signal<ListState<FilterValues<S>>>;
  readonly changes: Observable<ListState<FilterValues<S>>> = this.changesSubject.asObservable();

  constructor(private readonly config: UrlListStateConfig<S>) {
    this.defaultSize = config.defaultSize ?? DEFAULT_PAGE_SIZE;
    this.current = signal(this.parse(this.route.snapshot.queryParamMap));
    this.state = this.current.asReadonly();
    this.route.queryParamMap
      .pipe(
        map((params) => this.parse(params)),
        distinctUntilChanged((a, b) => this.keyOf(a) === this.keyOf(b)),
        takeUntilDestroyed(),
      )
      .subscribe((state) => {
        this.current.set(state);
        this.changesSubject.next(state);
      });
  }

  patch(patch: Partial<FilterValues<S>>, options: NavigationOptions = {}): void {
    const base = this.base();
    this.navigate(
      { ...base, filters: { ...base.filters, ...patch }, page: 0 },
      options,
    );
  }

  clear(keys?: readonly (keyof S)[], options: NavigationOptions = {}): void {
    const base = this.base();
    const cleared = keys
      ? Object.fromEntries(keys.map((key) => [key, null]))
      : emptyFilters(this.config.schema);
    this.navigate(
      { ...base, filters: { ...base.filters, ...cleared }, page: 0 },
      options,
    );
  }

  goToPage(page: number, size?: number): void {
    const base = this.base();
    this.navigate({
      ...base,
      page: Math.max(page, 0),
      size: size ?? base.size,
    });
  }

  sortBy(sort: SortState | null): void {
    const base = this.base();
    this.navigate({ ...base, sort: sort ?? this.config.defaultSort, page: 0 });
  }

  setView(view: string | undefined, patch: Partial<FilterValues<S>> = {}): void {
    const base = this.base();
    this.navigate({ ...base, view, filters: { ...base.filters, ...patch }, page: 0 });
  }

  queryParamsOf(state: ListState<FilterValues<S>>): Record<string, string> {
    const query = serializeFilters(this.config.schema, state.filters);
    if (state.view && this.config.views?.includes(state.view)) query["view"] = state.view;
    if (state.page > 0) query["page"] = String(state.page);
    if (state.size !== this.defaultSize) query["size"] = String(state.size);
    const sort = formatSort(state.sort);
    if (sort !== formatSort(this.config.defaultSort)) query["sort"] = sort as string;
    return query;
  }

  private base(): ListState<FilterValues<S>> {
    return this.target ?? this.current();
  }

  private navigate(next: ListState<FilterValues<S>>, options: NavigationOptions = {}): void {
    this.target = next;
    this.router
      .navigate([], {
        relativeTo: this.route,
        queryParams: this.queryParamsOf(next),
        replaceUrl: options.replaceUrl ?? false,
      })
      .finally(() => (this.target = null));
  }

  private keyOf(state: ListState<FilterValues<S>>): string {
    return JSON.stringify(this.queryParamsOf(state));
  }

  private parse(params: ParamMap): ListState<FilterValues<S>> {
    const parsed = parseFilters(this.config.schema, params);
    const size = nonNegativeInteger(params.get("size"));
    const view = params.get("view");
    return {
      filters: this.config.normalize ? this.config.normalize(parsed) : parsed,
      ...(view && this.config.views?.includes(view) ? { view } : {}),
      page: nonNegativeInteger(params.get("page")) ?? 0,
      size: size !== null && size >= 1 && size <= MAX_PAGE_SIZE ? size : this.defaultSize,
      sort:
        parseSort(params.get("sort"), this.config.sortable) ?? this.config.defaultSort,
    };
  }
}
