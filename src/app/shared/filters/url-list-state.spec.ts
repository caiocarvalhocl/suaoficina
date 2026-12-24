import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Location } from "@angular/common";
import { provideLocationMocks } from "@angular/common/testing";
import { Router, provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { booleanField, dateField, enumField, idField, textField } from "./filter-fields";
import { ListState, UrlListState } from "./url-list-state";

const SCHEMA = {
  search: textField(),
  status: enumField(["OPEN", "DONE"] as const),
  clientId: idField(),
  flag: booleanField(),
  from: dateField(),
  to: dateField(),
};

@Component({ standalone: true, template: "" })
class HostComponent {
  readonly listState = new UrlListState({
    schema: SCHEMA,
    sortable: ["id", "client.name"],
    defaultSort: { field: "id", direction: "desc" },
    normalize: (filters) =>
      filters.from && filters.to && filters.from > filters.to
        ? { ...filters, from: null, to: null }
        : filters,
  });
  readonly emissions: ListState<unknown>[] = [];

  constructor() {
    this.listState.changes.subscribe((state) => this.emissions.push(state));
  }
}

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe("UrlListState", () => {
  let harness: RouterTestingHarness;
  let router: Router;

  const open = async (url: string): Promise<HostComponent> => {
    harness = await RouterTestingHarness.create();
    return harness.navigateByUrl(url, HostComponent);
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: "list", component: HostComponent }]), provideLocationMocks()],
    });
    router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
  });

  describe("initializing from the URL", () => {
    it("uses the defaults for a clean URL", async () => {
      const host = await open("/list");
      expect(host.listState.state()).toEqual({
        filters: { search: null, status: null, clientId: null, flag: null, from: null, to: null },
        page: 0,
        size: 20,
        sort: { field: "id", direction: "desc" },
      });
      expect(host.emissions.length).toBe(1);
    });

    it("restores filters, page, size and sort", async () => {
      const host = await open(
        "/list?search=cg&status=DONE&clientId=5&flag=false&from=2026-12-01&to=2026-12-20&page=2&size=50&sort=client.name,asc",
      );
      const state = host.listState.state();
      expect(state.filters).toEqual({
        search: "cg",
        status: "DONE",
        clientId: 5,
        flag: false,
        from: "2026-12-01",
        to: "2026-12-20",
      });
      expect(state.page).toBe(2);
      expect(state.size).toBe(50);
      expect(state.sort).toEqual({ field: "client.name", direction: "asc" });
    });

    it("ignores invalid values", async () => {
      const host = await open("/list?status=NOPE&clientId=x&page=-1&size=9999&sort=password,asc&from=2026-99-99");
      const state = host.listState.state();
      expect(state.filters.status).toBeNull();
      expect(state.filters.clientId).toBeNull();
      expect(state.filters.from).toBeNull();
      expect(state.page).toBe(0);
      expect(state.size).toBe(20);
      expect(state.sort).toEqual({ field: "id", direction: "desc" });
    });

    it("normalizes the filters it parses", async () => {
      const host = await open("/list?from=2026-12-20&to=2026-12-01");
      expect(host.listState.state().filters.from).toBeNull();
      expect(host.listState.state().filters.to).toBeNull();
    });
  });

  describe("updating", () => {
    it("writes a patch to the URL and resets the page", async () => {
      const host = await open("/list?page=3");
      host.listState.patch({ status: "OPEN", clientId: 8 });
      await flush();
      expect(router.url).toBe("/list?status=OPEN&clientId=8");
      expect(host.listState.state().page).toBe(0);
      expect(host.listState.state().filters.status).toBe("OPEN");
    });

    it("removes a filter from the URL when it is patched to null", async () => {
      const host = await open("/list?status=OPEN&clientId=8");
      host.listState.patch({ status: null });
      await flush();
      expect(router.url).toBe("/list?clientId=8");
    });

    it("clears only the given keys", async () => {
      const host = await open("/list?status=OPEN&clientId=8&from=2026-12-01&to=2026-12-02");
      host.listState.clear(["from", "to"]);
      await flush();
      expect(router.url).toBe("/list?status=OPEN&clientId=8");
    });

    it("clears every filter but keeps the sort", async () => {
      const host = await open("/list?status=OPEN&clientId=8&page=2&sort=client.name,desc");
      host.listState.clear();
      await flush();
      expect(router.url).toBe("/list?sort=client.name,desc");
    });

    it("writes the page and the size only when they differ from the defaults", async () => {
      const host = await open("/list");
      host.listState.goToPage(2, 50);
      await flush();
      expect(router.url).toBe("/list?page=2&size=50");
      host.listState.goToPage(0, 20);
      await flush();
      expect(router.url).toBe("/list");
    });

    it("keeps the current size when only the page changes", async () => {
      const host = await open("/list?size=50");
      host.listState.goToPage(1);
      await flush();
      expect(router.url).toBe("/list?page=1&size=50");
    });

    it("never goes below the first page", async () => {
      const host = await open("/list?page=1");
      host.listState.goToPage(-4);
      await flush();
      expect(host.listState.state().page).toBe(0);
    });

    it("writes the sort and goes back to the first page", async () => {
      const host = await open("/list?page=4");
      host.listState.sortBy({ field: "client.name", direction: "desc" });
      await flush();
      expect(router.url).toBe("/list?sort=client.name,desc");
      host.listState.sortBy(null);
      await flush();
      expect(router.url).toBe("/list");
    });

    it("does not write the default sort", async () => {
      const host = await open("/list");
      host.listState.sortBy({ field: "id", direction: "desc" });
      await flush();
      expect(router.url).toBe("/list");
    });

    it("accumulates patches made before the navigation finishes", async () => {
      const host = await open("/list");
      host.listState.patch({ status: "OPEN" });
      host.listState.patch({ clientId: 3 });
      await flush();
      expect(host.listState.state().filters.status).toBe("OPEN");
      expect(host.listState.state().filters.clientId).toBe(3);
    });

    it("replaces the history entry when asked to", async () => {
      const host = await open("/list");
      const spy = spyOn(router, "navigate").and.callThrough();
      host.listState.patch({ search: "cg" }, { replaceUrl: true });
      expect(spy.calls.mostRecent().args[1]).toEqual(jasmine.objectContaining({ replaceUrl: true }));
      await flush();
    });

    it("pushes a history entry by default", async () => {
      const host = await open("/list");
      const spy = spyOn(router, "navigate").and.callThrough();
      host.listState.patch({ search: "cg" });
      expect(spy.calls.mostRecent().args[1]).toEqual(jasmine.objectContaining({ replaceUrl: false }));
      await flush();
    });

    it("emits once per distinct state", async () => {
      const host = await open("/list");
      host.listState.patch({ status: "OPEN" });
      await flush();
      host.listState.patch({ status: "OPEN" });
      await flush();
      expect(host.emissions.length).toBe(2);
    });
  });

  describe("browser history", () => {
    it("restores the previous state on back and the next on forward", async () => {
      const host = await open("/list");
      host.listState.patch({ status: "OPEN" });
      await flush();
      host.listState.patch({ status: "DONE" });
      await flush();
      const location = TestBed.inject(Location);

      location.back();
      await flush();
      expect(host.listState.state().filters.status).toBe("OPEN");

      location.back();
      await flush();
      expect(host.listState.state().filters.status).toBeNull();

      location.forward();
      await flush();
      expect(host.listState.state().filters.status).toBe("OPEN");
      expect(host.emissions.map((state) => (state as ListState<{ status: string | null }>).filters.status)).toEqual([
        null,
        "OPEN",
        "DONE",
        "OPEN",
        null,
        "OPEN",
      ]);
    });
  });
});
