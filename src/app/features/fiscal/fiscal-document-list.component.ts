import { CommonModule } from "@angular/common";
import { AfterViewChecked, Component, DestroyRef, OnInit, computed, inject, signal } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { RouterLink } from "@angular/router";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { TableModule, TableLazyLoadEvent } from "primeng/table";
import { DropdownModule } from "primeng/dropdown";
import { ButtonModule } from "primeng/button";
import { TagModule } from "primeng/tag";
import { catchError, of, switchMap, tap } from "rxjs";
import { FiscalDocumentService, FiscalDocumentRow, FISCAL_TYPES, FISCAL_STATUSES, FISCAL_TYPE_LABELS, FISCAL_STATUS_LABELS, FISCAL_SORT_FIELDS, saveFiscalXml } from "@core/services/fiscal-document.service";
import { ExportService } from "@core/services/export.service";
import { ExportButtonComponent } from "@shared/components/export-button/export-button.component";
import { CsvColumn, csvDate } from "@shared/utils/csv-export.util";
import { TableFilterComponent } from "@shared/components/table-filter/table-filter.component";
import { PeriodFilterComponent } from "@shared/components/period-filter/period-filter.component";
import { ActiveFiltersComponent } from "@shared/components/active-filters/active-filters.component";
import { dateField, enumField } from "@shared/filters/filter-fields";
import { UrlListState } from "@shared/filters/url-list-state";
import { ListTableAdapter } from "@shared/filters/list-table-adapter";
import { ActiveFilterChip, periodChip, presentChips, valueChip } from "@shared/filters/filter-chips";
import { DateRange, isRangeInverted } from "@shared/utils/date-range.util";
import { tableSortOrder } from "@shared/utils/list-sort.util";

const schema = { type: enumField(FISCAL_TYPES), status: enumField(FISCAL_STATUSES), from: dateField(), to: dateField() };
type FilterKey = keyof typeof schema;

@Component({
  selector: "app-fiscal-document-list",
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TableModule, DropdownModule, ButtonModule, TagModule, TableFilterComponent, PeriodFilterComponent, ActiveFiltersComponent, ExportButtonComponent],
  templateUrl: "./fiscal-document-list.component.html",
})
export class FiscalDocumentListComponent implements OnInit, AfterViewChecked {
  private readonly service = inject(FiscalDocumentService);
  private readonly exports = inject(ExportService);
  private readonly destroyRef = inject(DestroyRef);
  readonly listState = new UrlListState({
    schema, sortable: FISCAL_SORT_FIELDS,
    defaultSort: { field: "issuedAt", direction: "desc" },
    normalize: filters => isRangeInverted(filters) ? { ...filters, from: null, to: null } : filters,
  });
  private readonly adapter = new ListTableAdapter(this.listState, FISCAL_SORT_FIELDS);
  readonly state = this.listState.state;
  readonly filters = computed(() => this.state().filters);
  readonly first = computed(() => this.state().page * this.state().size);
  readonly sortOrder = computed(() => tableSortOrder(this.state().sort));
  readonly rows = signal<FiscalDocumentRow[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly error = signal(false);
  readonly downloadError = signal(false);
  readonly types = FISCAL_TYPE_LABELS;
  readonly statuses = FISCAL_STATUS_LABELS;
  readonly typeOptions = [{ label: "Todos", value: null }, ...FISCAL_TYPES.map(value => ({ label: this.types[value], value }))];
  readonly statusOptions = [{ label: "Todos", value: null }, ...FISCAL_STATUSES.map(value => ({ label: this.statuses[value], value }))];
  readonly chips = computed(() => {
    const filters = this.filters();
    return presentChips<FilterKey>([
      valueChip("type", "Tipo", filters.type && this.types[filters.type]),
      valueChip("status", "Status", filters.status && this.statuses[filters.status]),
      periodChip("Emissão", filters, "from", "to"),
    ]);
  });

  readonly exportCsv = () => {
    const state = this.state();
    const columns: CsvColumn<FiscalDocumentRow>[] = [
      { header: "Número", value: row => row.number },
      { header: "Série", value: row => row.series },
      { header: "Tipo", value: row => this.types[row.type] },
      { header: "Origem", value: row => row.saleId ? `Venda #${row.saleId}` : `OS #${row.orderNumber ?? row.orderId}` },
      { header: "Cliente", value: row => row.clientName },
      { header: "Status", value: row => this.statuses[row.status] },
      { header: "Emissão", value: row => csvDate(row.issuedAt) },
      { header: "Total", value: row => row.total },
    ];
    return this.exports.export("notas-fiscais", (page, size) => this.service.list({ ...state.filters, sort: state.sort, page, size }), columns);
  };

  ngOnInit(): void {
    this.listState.changes.pipe(
      tap(() => {
        this.adapter.stateApplied();
        this.loading.set(true);
        this.error.set(false);
      }),
      switchMap(state => this.service.list({ ...state.filters, page: state.page, size: state.size, sort: state.sort }).pipe(
        catchError(() => { this.error.set(true); return of(null); }),
      )),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(page => {
      this.rows.set(page?.content ?? []);
      this.total.set(page?.totalElements ?? 0);
      this.loading.set(false);
    });
  }

  ngAfterViewChecked(): void { this.adapter.viewChecked(); }
  onLazyLoad(event: TableLazyLoadEvent): void { this.adapter.handle(event); }
  selectPeriod(range: DateRange): void { this.listState.patch({ from: range.from, to: range.to }); }
  removeChip(chip: ActiveFilterChip): void { this.listState.clear(chip.keys as FilterKey[]); }
  typeLabel(row: FiscalDocumentRow): string { return this.types[row.type]; }
  statusLabel(row: FiscalDocumentRow): string { return this.statuses[row.status]; }

  download(row: FiscalDocumentRow): void {
    this.downloadError.set(false);
    this.service.downloadXml(row.id).subscribe({
      next: xml => saveFiscalXml(xml, row.id),
      error: () => this.downloadError.set(true),
    });
  }
}

