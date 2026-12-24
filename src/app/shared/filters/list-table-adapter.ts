import { TableLazyLoadEvent } from "primeng/table";
import { FilterSchema } from "./filter-fields";
import { UrlListState } from "./url-list-state";
import { sameSort, sortFromTableEvent } from "../utils/list-sort.util";

export class ListTableAdapter<S extends FilterSchema> {
  private applyingState = false;

  constructor(
    private readonly listState: UrlListState<S>,
    private readonly sortable: readonly string[],
  ) {}

  stateApplied(): void {
    this.applyingState = true;
  }

  viewChecked(): void {
    this.applyingState = false;
  }

  handle(event: TableLazyLoadEvent): void {
    if (this.applyingState) return;
    const state = this.listState.state();
    const size = event.rows ?? state.size;
    const page = Math.floor((event.first ?? 0) / size);
    const sort = sortFromTableEvent(event, this.sortable);
    if (sort && !sameSort(sort, state.sort)) {
      this.listState.sortBy(sort);
      return;
    }
    if (page !== state.page || size !== state.size) this.listState.goToPage(page, size);
  }
}
