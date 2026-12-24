import { signal } from "@angular/core";
import { ListState, UrlListState } from "./url-list-state";
import { ListTableAdapter } from "./list-table-adapter";
import { FilterSchema } from "./filter-fields";

describe("ListTableAdapter", () => {
  const state = signal<ListState<unknown>>({
    filters: {},
    page: 1,
    size: 20,
    sort: { field: "createdAt", direction: "desc" },
  });
  let listState: jasmine.SpyObj<UrlListState<FilterSchema>>;
  let adapter: ListTableAdapter<FilterSchema>;

  beforeEach(() => {
    listState = jasmine.createSpyObj("UrlListState", ["sortBy", "goToPage"], { state });
    adapter = new ListTableAdapter(listState, ["createdAt", "client.name"]);
  });

  it("asks for another page when the paginator moves", () => {
    adapter.handle({ first: 40, rows: 20, sortField: "createdAt", sortOrder: -1 });
    expect(listState.goToPage).toHaveBeenCalledWith(2, 20);
    expect(listState.sortBy).not.toHaveBeenCalled();
  });

  it("asks for another page size", () => {
    adapter.handle({ first: 0, rows: 50 });
    expect(listState.goToPage).toHaveBeenCalledWith(0, 50);
  });

  it("asks for a new sort when a header is clicked", () => {
    adapter.handle({ first: 0, rows: 20, sortField: "client.name", sortOrder: 1 });
    expect(listState.sortBy).toHaveBeenCalledWith({ field: "client.name", direction: "asc" });
    expect(listState.goToPage).not.toHaveBeenCalled();
  });

  it("does nothing when the event matches the state", () => {
    adapter.handle({ first: 20, rows: 20, sortField: "createdAt", sortOrder: -1 });
    expect(listState.goToPage).not.toHaveBeenCalled();
    expect(listState.sortBy).not.toHaveBeenCalled();
  });

  it("ignores the events the table raises while the state is being applied", () => {
    adapter.stateApplied();
    adapter.handle({ first: 0, rows: 20, sortField: "client.name", sortOrder: 1 });
    expect(listState.sortBy).not.toHaveBeenCalled();
    expect(listState.goToPage).not.toHaveBeenCalled();
    adapter.viewChecked();
    adapter.handle({ first: 0, rows: 20, sortField: "client.name", sortOrder: 1 });
    expect(listState.sortBy).toHaveBeenCalled();
  });

  it("ignores sorting by a column that is not sortable", () => {
    adapter.handle({ first: 20, rows: 20, sortField: "payment", sortOrder: 1 });
    expect(listState.sortBy).not.toHaveBeenCalled();
  });
});
