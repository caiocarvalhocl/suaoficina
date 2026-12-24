import { ExportService } from "@core/services/export.service";
import { ExportButtonComponent } from "@shared/components/export-button/export-button.component";
import { CsvColumn, csvDate } from "@shared/utils/csv-export.util";
import { formatDocument } from "@shared/utils/document.util";
import { escapeHtml } from "@shared/utils/escape-html.util";
import { Component, DestroyRef, OnInit, AfterViewChecked, computed, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { CommonModule, DatePipe } from "@angular/common";
import { RouterLink } from "@angular/router";
import { FormsModule } from "@angular/forms";
import { TableModule, TableLazyLoadEvent } from "primeng/table";
import { ButtonModule } from "primeng/button";
import { DropdownModule } from "primeng/dropdown";
import { TagModule } from "primeng/tag";
import { ConfirmDialogModule } from "primeng/confirmdialog";
import { ToastModule } from "primeng/toast";
import { TooltipModule } from "primeng/tooltip";
import { ConfirmationService, MessageService } from "primeng/api";
import { Observable, Subject, catchError, map, merge, of, switchMap, tap } from "rxjs";
import { ClientService, Client } from "../../../core/services/client.service";
import {
  FilterState,
  TableFilterComponent,
} from "@shared/components/table-filter/table-filter.component";
import { PermissionService } from "@core/auth/permission.service";
import { TableActionsComponent } from "@shared/components/table-actions/table-actions.component";
import { ActiveFiltersComponent } from "@shared/components/active-filters/active-filters.component";
import { PeriodFilterComponent } from "@shared/components/period-filter/period-filter.component";
import {
  ActiveFilterChip,
  periodChip,
  presentChips,
  valueChip,
} from "@shared/filters/filter-chips";
import { ListTableAdapter } from "@shared/filters/list-table-adapter";
import { ListState, UrlListState } from "@shared/filters/url-list-state";
import { DateRange } from "@shared/utils/date-range.util";
import { tableSortOrder } from "@shared/utils/list-sort.util";
import { Page } from "@shared/types/Page";
import { CLIENT_LIST_CONFIG, ClientListFilters } from "./client-list.filters";

type FilterKey = keyof ClientListFilters;

const BASIC_FILTER_KEYS: readonly FilterKey[] = ["search", "active"];

@Component({
  selector: "app-client-list",
  standalone: true,
  imports: [
    ExportButtonComponent,
    CommonModule,
    RouterLink,
    FormsModule,
    TableModule,
    ButtonModule,
    DropdownModule,
    TagModule,
    ConfirmDialogModule,
    ToastModule,
    TooltipModule,
    DatePipe,
    TableFilterComponent,
    TableActionsComponent,
    ActiveFiltersComponent,
    PeriodFilterComponent,
  ],
  providers: [ConfirmationService, MessageService],
  templateUrl: "./client-list.component.html",
})
export class ClientListComponent implements OnInit, AfterViewChecked {
  private readonly exportService = inject(ExportService);
  readonly exportCsv = () => {
    const state = this.state();
    const query = { ...state.filters, sort: state.sort };
    const columns: CsvColumn<Client>[] = [
      { header: "Nome", value: row => row.name },
      { header: "E-mail", value: row => row.email },
      { header: "CPF/CNPJ", value: row => row.documentNumber ? this.formatDocument(row.documentNumber) : '' },
      { header: "Telefone", value: row => row.phone },
      { header: "Cidade", value: row => row.city ? row.city + '/' + (row.state ?? '') : '' },
      { header: "Veículos", value: row => row.totalVehicles ?? 0 },
      { header: "Status", value: row => row.active ? 'Ativo' : 'Inativo' },
      { header: "Cadastro", value: row => csvDate(row.createdAt) },
    ];
    return this.exportService.export("clientes", (page, size) => this.clientService.findAll({ ...query, page, size }), columns);
  };

  readonly formatDocument = formatDocument;
  readonly permissions = inject(PermissionService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly clientService = inject(ClientService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);

  readonly listState = new UrlListState(CLIENT_LIST_CONFIG);
  private readonly tableAdapter = new ListTableAdapter(this.listState, CLIENT_LIST_CONFIG.sortable);
  private readonly reloadRequests = new Subject<void>();

  clients = signal<Client[]>([]);
  loading = signal(false);
  totalRecords = signal(0);

  readonly state = this.listState.state;
  readonly filters = computed(() => this.state().filters);
  readonly first = computed(() => this.state().page * this.state().size);
  readonly sortOrder = computed(() => tableSortOrder(this.state().sort));

  readonly chips = computed<ActiveFilterChip<FilterKey>[]>(() => {
    const filters = this.filters();
    return presentChips<FilterKey>([
      valueChip("search", "Busca", filters.search),
      valueChip(
        "active",
        "Status",
        filters.active === null ? null : filters.active ? "Ativo" : "Inativo",
      ),
      periodChip(
        "Cadastro",
        { from: filters.createdFrom, to: filters.createdTo },
        "createdFrom",
        "createdTo",
      ),
    ]);
  });

  readonly advancedFilterCount = computed(
    () => this.chips().filter((chip) => !BASIC_FILTER_KEYS.includes(chip.id as FilterKey)).length,
  );

  ngOnInit(): void {
    merge(
      this.listState.changes.pipe(tap(() => this.tableAdapter.stateApplied())),
      this.reloadRequests.pipe(map(() => this.state())),
    )
      .pipe(
        switchMap((state) => this.fetchClients(state)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((response) => this.showPage(response));
  }

  ngAfterViewChecked(): void {
    this.tableAdapter.viewChecked();
  }

  private fetchClients(state: ListState<ClientListFilters>): Observable<Page<Client> | null> {
    this.loading.set(true);
    return this.clientService
      .findAll({ ...state.filters, page: state.page, size: state.size, sort: state.sort })
      .pipe(
        catchError(() => {
          this.loading.set(false);
          this.messageService.add({
            severity: "error",
            summary: "Erro",
            detail: "Não foi possível carregar os clientes",
          });
          return of(null);
        }),
      );
  }

  private showPage(response: Page<Client> | null): void {
    if (!response) return;
    this.clients.set(response.content);
    this.totalRecords.set(response.totalElements);
    this.loading.set(false);
    const beyondLastPage = response.content.length === 0 && response.totalElements > 0;
    if (beyondLastPage) this.listState.goToPage(Math.max(response.totalPages - 1, 0));
  }

  onTableLazyLoad(event: TableLazyLoadEvent): void {
    this.tableAdapter.handle(event);
  }

  onFilter(filter: FilterState): void {
    this.listState.patch({
      search: filter.search.trim() || null,
      active: filter.active,
    });
  }

  onCreatedPeriodChange(range: DateRange): void {
    this.listState.patch({ createdFrom: range.from, createdTo: range.to });
  }

  removeChip(chip: ActiveFilterChip): void {
    this.listState.clear(chip.keys as FilterKey[]);
  }

  clearFilters(preserveSearch = false): void {
    const keys = (Object.keys(this.filters()) as FilterKey[]).filter((key) => key !== "search");
    this.listState.clear(preserveSearch ? keys : undefined);
  }

  refresh(): void {
    this.reloadRequests.next();
  }

  confirmToggleStatus(client: Client): void {
    const action = client.active ? "desativar" : "ativar";
    this.confirmationService.confirm({
      message: `Deseja realmente ${action} o cliente "${escapeHtml(client.name)}"?`,
      header: "Confirmar",
      icon: "pi pi-exclamation-triangle",
      acceptLabel: `Sim, ${action}`,
      rejectLabel: "Cancelar",
      rejectButtonStyleClass: "p-button-text p-button-secondary",
      acceptButtonStyleClass: "p-button-primary mx-2",
      accept: () => this.toggleStatus(client),
    });
  }

  toggleStatus(client: Client): void {
    this.clientService.toggleStatus(client.id!).subscribe({
      next: () => {
        const action = client.active ? "desativado" : "ativado";
        this.messageService.add({
          severity: "success",
          summary: "Sucesso",
          detail: `Cliente ${action} com sucesso`,
        });
        this.refresh();
      },
      error: () => {
        this.messageService.add({
          severity: "error",
          summary: "Erro",
          detail: "Não foi possível alterar o status do cliente",
        });
      },
    });
  }
}
