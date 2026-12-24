import { ExportService } from "@core/services/export.service";
import { ExportButtonComponent } from "@shared/components/export-button/export-button.component";
import { CsvColumn, csvDate } from "@shared/utils/csv-export.util";
import { HttpErrorResponse } from "@angular/common/http";
import { escapeHtml } from "@shared/utils/escape-html.util";
import { AfterViewChecked, Component, DestroyRef, OnInit, computed, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { CommonModule, DatePipe } from "@angular/common";
import { RouterLink } from "@angular/router";
import { FormsModule } from "@angular/forms";
import { TableModule, TableLazyLoadEvent } from "primeng/table";
import { ButtonModule } from "primeng/button";
import { TagModule } from "primeng/tag";
import { ConfirmDialogModule } from "primeng/confirmdialog";
import { ToastModule } from "primeng/toast";
import { TooltipModule } from "primeng/tooltip";
import { ConfirmationService, MessageService } from "primeng/api";
import { Observable, Subject, catchError, map, merge, of, switchMap, tap } from "rxjs";
import { VehicleService, Vehicle } from "../../../core/services/vehicle.service";
import { Client, ClientService } from "../../../core/services/client.service";
import { Page } from "@shared/types/Page";
import {
  FilterState,
  TableFilterComponent,
} from "@shared/components/table-filter/table-filter.component";
import { PermissionService } from "@core/auth/permission.service";
import { TableActionsComponent } from "@shared/components/table-actions/table-actions.component";
import { ActiveFiltersComponent } from "@shared/components/active-filters/active-filters.component";
import { EntityFilterComponent } from "@shared/components/entity-filter/entity-filter.component";
import { PeriodFilterComponent } from "@shared/components/period-filter/period-filter.component";
import { TextFilterComponent } from "@shared/components/text-filter/text-filter.component";
import {
  ActiveFilterChip,
  periodChip,
  presentChips,
  valueChip,
} from "@shared/filters/filter-chips";
import { EntityOption, EntitySelection } from "@shared/filters/entity-selection";
import { ListTableAdapter } from "@shared/filters/list-table-adapter";
import { ListState, UrlListState } from "@shared/filters/url-list-state";
import { DateRange } from "@shared/utils/date-range.util";
import { tableSortOrder } from "@shared/utils/list-sort.util";
import {
  VEHICLE_LIST_CONFIG,
  VEHICLE_YEAR_MAX_LENGTH,
  VehicleListFilters,
} from "./vehicle-list.filters";

type FilterKey = keyof VehicleListFilters;

const BASIC_FILTER_KEYS: readonly FilterKey[] = ["search", "active"];

@Component({
  selector: "app-vehicle-list",
  standalone: true,
  imports: [
    ExportButtonComponent,
    CommonModule,
    RouterLink,
    FormsModule,
    TableModule,
    ButtonModule,
    TagModule,
    ConfirmDialogModule,
    ToastModule,
    TooltipModule,
    DatePipe,
    TableFilterComponent,
    TableActionsComponent,
    ActiveFiltersComponent,
    EntityFilterComponent,
    PeriodFilterComponent,
    TextFilterComponent,
  ],
  providers: [ConfirmationService, MessageService],
  templateUrl: "./vehicle-list.component.html",
})
export class VehicleListComponent implements OnInit, AfterViewChecked {
  private readonly exportService = inject(ExportService);
  readonly exportCsv = () => {
    const state = this.state();
    const query = { ...this.filters(), sort: state.sort };
    const columns: CsvColumn<Vehicle>[] = [
      { header: "Placa", value: row => row.licensePlate },
      { header: "Marca", value: row => row.brand },
      { header: "Modelo", value: row => row.model },
      { header: "Ano", value: row => row.year },
      { header: "Cor", value: row => row.color },
      { header: "Cliente", value: row => row.clientName },
      { header: "Status", value: row => row.active ? 'Ativo' : 'Inativo' },
      { header: "Cadastro", value: row => csvDate(row.createdAt) },
    ];
    return this.exportService.export("veiculos", (page, size) => this.vehicleService.findAll({ ...query, page, size }), columns);
  };

  readonly permissions = inject(PermissionService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly vehicleService = inject(VehicleService);
  private readonly clientService = inject(ClientService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);

  readonly yearMaxLength = VEHICLE_YEAR_MAX_LENGTH;

  readonly listState = new UrlListState(VEHICLE_LIST_CONFIG);
  private readonly tableAdapter = new ListTableAdapter(this.listState, VEHICLE_LIST_CONFIG.sortable);
  private readonly reloadRequests = new Subject<void>();

  vehicles = signal<Vehicle[]>([]);
  loading = signal(false);
  totalRecords = signal(0);

  readonly state = this.listState.state;
  readonly filters = computed(() => ({ ...this.state().filters, clientId: this.permissions.can().viewClients ? this.state().filters.clientId : null }));
  readonly first = computed(() => this.state().page * this.state().size);
  readonly sortOrder = computed(() => tableSortOrder(this.state().sort));

  readonly clientSelection = new EntitySelection<Client>({
    fetchById: (id) => this.clientService.findById(id),
    labelOf: (client) => client.name,
  });

  readonly searchClients = (term: string): Observable<EntityOption<Client>[]> =>
    this.clientService
      .search(term, true)
      .pipe(map((clients) => clients.map((client) => this.clientSelection.toOption(client))));

  readonly chips = computed<ActiveFilterChip<FilterKey>[]>(() => {
    const filters = this.filters();
    return presentChips<FilterKey>([
      valueChip("search", "Busca", filters.search),
      valueChip(
        "active",
        "Status",
        filters.active === null ? null : filters.active ? "Ativo" : "Inativo",
      ),
      valueChip("clientId", "Cliente", filters.clientId !== null ? this.clientSelection.label() : null),
      valueChip("brand", "Marca", filters.brand),
      valueChip("model", "Modelo", filters.model),
      valueChip("year", "Ano", filters.year),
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
      this.listState.changes.pipe(tap((state) => this.applyState(state))),
      this.reloadRequests.pipe(map(() => this.state())),
    )
      .pipe(
        switchMap((state) => this.fetchVehicles(state)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((response) => this.showPage(response));
  }

  ngAfterViewChecked(): void {
    this.tableAdapter.viewChecked();
  }

  private applyState(state: ListState<VehicleListFilters>): void {
    this.tableAdapter.stateApplied();
    this.clientSelection.sync(this.permissions.can().viewClients ? state.filters.clientId : null);
  }

  private fetchVehicles(state: ListState<VehicleListFilters>): Observable<Page<Vehicle> | null> {
    this.loading.set(true);
    return this.vehicleService
      .findAll({ ...this.filters(), page: state.page, size: state.size, sort: state.sort })
      .pipe(
        catchError(() => {
          this.loading.set(false);
          this.messageService.add({
            severity: "error",
            summary: "Erro",
            detail: "Não foi possível carregar os veículos",
          });
          return of(null);
        }),
      );
  }

  private showPage(response: Page<Vehicle> | null): void {
    if (!response) return;
    this.vehicles.set(response.content);
    this.totalRecords.set(response.totalElements);
    this.loading.set(false);
    const beyondLastPage = response.content.length === 0 && this.state().page > 0;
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

  onClientChange(option: EntityOption<Client> | null): void {
    this.clientSelection.choose(option);
    this.listState.patch({ clientId: option?.id ?? null });
  }

  onBrandChange(brand: string | null): void {
    this.listState.patch({ brand });
  }

  onModelChange(model: string | null): void {
    this.listState.patch({ model });
  }

  onYearChange(year: string | null): void {
    this.listState.patch({ year });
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

  confirmDelete(vehicle: Vehicle): void {
    if (!this.permissions.can().editRegistry || vehicle.id === undefined) return;
    this.confirmationService.confirm({
      header: "Excluir veículo?",
      message: `Esta ação é permanente e não pode ser desfeita. ${escapeHtml(vehicle.licensePlate)} será removido. Se houver histórico, prefira desativar.`,
      icon: "pi pi-exclamation-triangle",
      rejectLabel: "Cancelar",
      acceptLabel: "Excluir",
      defaultFocus: "reject",
      rejectButtonStyleClass: "p-button-text p-button-secondary",
      acceptButtonStyleClass: "p-button-danger",
      accept: () => this.deleteVehicle(vehicle.id!),
    });
  }

  private deleteVehicle(id: number): void {
    this.vehicleService.delete(id).subscribe({
      next: () => {
        this.messageService.add({
          severity: "success",
          summary: "Sucesso",
          detail: "Veículo excluído com sucesso.",
        });
        this.refresh();
      },
      error: (error: HttpErrorResponse) => {
        const conflict = error.status === 409;
        const knownError = conflict || error.status === 400 || error.status === 404;
        this.messageService.add({
          severity: conflict ? "warn" : "error",
          summary: conflict ? "Atenção" : "Erro",
          detail: (knownError && error.error?.message) || "Não foi possível excluir o veículo",
        });
      },
    });
  }

  confirmToggleStatus(vehicle: Vehicle): void {
    const action = vehicle.active ? "desativar" : "ativar";
    this.confirmationService.confirm({
      message: `Deseja realmente ${action} o veículo "${escapeHtml(vehicle.licensePlate)}"?`,
      header: "Confirmar",
      icon: "pi pi-exclamation-triangle",
      acceptLabel: `Sim, ${action}`,
      rejectLabel: "Cancelar",
      rejectButtonStyleClass: "p-button-text p-button-secondary",
      acceptButtonStyleClass: "p-button-primary mx-2",
      accept: () => this.toggleStatus(vehicle),
    });
  }

  toggleStatus(vehicle: Vehicle): void {
    this.vehicleService.toggleStatus(vehicle.id!).subscribe({
      next: () => {
        const action = vehicle.active ? "desativado" : "ativado";
        this.messageService.add({
          severity: "success",
          summary: "Sucesso",
          detail: `Veículo ${action} com sucesso`,
        });
        this.refresh();
      },
      error: () => {
        this.messageService.add({
          severity: "error",
          summary: "Erro",
          detail: "Não foi possível alterar o status do veículo",
        });
      },
    });
  }
}
