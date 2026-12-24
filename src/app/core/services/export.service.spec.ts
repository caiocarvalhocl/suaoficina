import { ExportService, ExportProgress } from "./export.service";
import { Page } from "@shared/types/Page";
import { Subject, of } from "rxjs";

describe("ExportService", () => {
  const service = new ExportService();
  const columns = [{ header: "Valor", value: (row: number) => row }];
  const page = (number: number, totalElements: number): Page<number> => ({
    number, totalElements, size: 100, totalPages: Math.ceil(totalElements / 100),
    content: Array.from({ length: Math.min(100, totalElements - number * 100) }, (_, index) => index + number * 100),
  });

  beforeEach(() => {
    spyOn(URL, "createObjectURL").and.returnValue("blob:test");
    spyOn(URL, "revokeObjectURL");
    spyOn(HTMLAnchorElement.prototype, "click");
  });

  it("exports successive pages and reports progress", () => {
    const fetch = jasmine.createSpy("fetch").and.callFake((index: number) => of(page(index, 201)));
    const progress: ExportProgress[] = [];
    service.export("test", fetch, columns).subscribe(value => progress.push(value));
    expect(fetch.calls.allArgs()).toEqual([[0, 100], [1, 100], [2, 100]]);
    expect(progress.map(value => value.count)).toEqual([100, 200, 201]);
    expect(progress[2].done).toBeTrue();
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  });

  it("limits results and warns", () => {
    const fetch = jasmine.createSpy("fetch").and.callFake((index: number) => of(page(index, 5100)));
    let result: ExportProgress | undefined;
    service.export("test", fetch, columns).subscribe(value => result = value);
    expect(fetch).toHaveBeenCalledTimes(50);
    expect(result?.count).toBe(5000);
    expect(result?.warning).toContain("5.000");
  });

  it("cancels the active page when unsubscribed", () => {
    const pending = new Subject<Page<number>>();
    const subscription = service.export("test", () => pending, columns).subscribe();
    subscription.unsubscribe();
    expect(pending.observed).toBeFalse();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("exports already loaded rows", () => {
    service.rows("test", [1, 2], columns).subscribe(value => expect(value.count).toBe(2));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  });

  it("fetches at most four additional pages concurrently and preserves page order", () => {
    const pending = Array.from({ length: 6 }, () => new Subject<Page<number>>());
    const fetch = jasmine.createSpy("fetch").and.callFake((index: number) => index === 0 ? of(page(0, 601)) : pending[index - 1]);
    const exported: number[] = [];
    service.export<number>("test", fetch, [{ header: "Valor", value: row => { exported.push(row); return row; } }]).subscribe();
    expect(fetch.calls.allArgs()).toEqual([[0, 100], [1, 100], [2, 100], [3, 100], [4, 100]]);
    pending[3].next(page(4, 601));
    pending[3].complete();
    expect(fetch).toHaveBeenCalledWith(5, 100);
    pending[4].next(page(5, 601));
    pending[4].complete();
    expect(fetch).toHaveBeenCalledWith(6, 100);
    for (const index of [6, 3, 2, 1]) {
      pending[index - 1].next(page(index, 601));
      pending[index - 1].complete();
    }
    expect(exported).toEqual(Array.from({ length: 601 }, (_, index) => index));
  });

  it("deduplicates IDs in page order and preserves items without an ID", () => {
    const rows = [{ id: 1, name: "first" }, { name: "unidentified" }, { id: 1, name: "duplicate" }, { name: "unidentified" }];
    const exported: string[] = [];
    service.export("test", index => of({
      content: rows.slice(index * 2, index * 2 + 2), number: index, size: 100, totalElements: 4, totalPages: 2,
    }), [{ header: "Nome", value: row => { exported.push(row.name); return row.name; } }]).subscribe();
    expect(exported).toEqual(["first", "unidentified", "unidentified"]);
  });

  it("aborts and cancels other pages when one fails", () => {
    const pending = new Subject<Page<number>>();
    const failure = new Subject<Page<number>>();
    const error = new Error("failed");
    const errors: unknown[] = [];
    service.export("test", index => index === 0 ? of(page(0, 301)) : index === 2 ? failure : pending, columns)
      .subscribe({ error: value => errors.push(value) });
    failure.error(error);
    expect(errors).toEqual([error]);
    expect(pending.observed).toBeFalse();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
});
