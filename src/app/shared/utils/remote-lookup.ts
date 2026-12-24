import { signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  Observable,
  Subject,
  catchError,
  debounceTime,
  of,
  switchMap,
} from "rxjs";

export const LOOKUP_DEBOUNCE_MS = 300;
export const LOOKUP_PAGE_SIZE = 20;

export class RemoteLookup<T> {
  readonly suggestions = signal<T[]>([]);

  private readonly terms = new Subject<string>();

  constructor(
    fetch: (term: string) => Observable<T[]>,
    debounceMs = LOOKUP_DEBOUNCE_MS,
  ) {
    this.terms
      .pipe(
        debounceTime(debounceMs),
        switchMap((term) => fetch(term).pipe(catchError(() => of([] as T[])))),
        takeUntilDestroyed(),
      )
      .subscribe((items) => this.suggestions.set(items));
  }

  search(term: string): void {
    this.terms.next(term.trim());
  }
}
