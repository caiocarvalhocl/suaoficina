import { Injectable } from "@angular/core";
import { Observable, concat, defer, filter, map, mergeMap, of, range, switchMap, tap } from "rxjs";
import { Page } from "@shared/types/Page";
import { buildCsv, CsvColumn, downloadCsv } from "@shared/utils/csv-export.util";
import { todayInBrasilia, toIsoDate } from "@shared/utils/revenue-period.util";

export interface ExportProgress {
  count: number;
  done: boolean;
  warning: string;
}

export const EXPORT_LIMIT = 5000;

@Injectable({ providedIn: "root" })
export class ExportService {
  export<T>(name: string, fetch: (page: number, size: number) => Observable<Page<T>>, columns: readonly CsvColumn<T>[]): Observable<ExportProgress> {
    return defer(() => {
      const rows: T[] = [];
      const ids = new Set<unknown>();
      return fetch(0, 100).pipe(
        switchMap(first => {
          const pageCount = Math.max(1, Math.min(first.totalPages, Math.ceil(EXPORT_LIMIT / 100)));
          const pending = new Map<number, Page<T>>();
          let nextPage = 0;
          return concat(of(first), range(1, pageCount - 1).pipe(mergeMap(index => fetch(index, 100), 4))).pipe(
            map(page => {
              pending.set(page.number, page);
              const previous = nextPage;
              while (pending.has(nextPage)) {
                const current = pending.get(nextPage)!;
                pending.delete(nextPage++);
                for (const row of current.content) {
                  if (rows.length >= EXPORT_LIMIT) break;
                  if (typeof row === "object" && row !== null && "id" in row && row.id != null) {
                    if (ids.has(row.id)) continue;
                    ids.add(row.id);
                  }
                  rows.push(row);
                }
              }
              if (previous === nextPage) return null;
              const done = nextPage >= pageCount;
              return {
                count: rows.length,
                done,
                warning: done && (first.totalElements > EXPORT_LIMIT || first.totalPages > pageCount) ? "Exportação limitada a 5.000 linhas. Refine os filtros." : "",
              };
            }),
            filter((progress): progress is ExportProgress => progress !== null),
            tap(progress => {
              if (progress.done) downloadCsv(buildCsv(rows, columns), `suaoficina-${name}-${toIsoDate(todayInBrasilia())}.csv`);
            }),
          );
        }),
      );
    });
  }

  rows<T>(name: string, rows: readonly T[], columns: readonly CsvColumn<T>[]): Observable<ExportProgress> {
    return this.export(name, (page, size) => of({
      content: rows.slice(page * size, (page + 1) * size),
      number: page, size, totalElements: rows.length, totalPages: Math.ceil(rows.length / size),
    }), columns);
  }
}
