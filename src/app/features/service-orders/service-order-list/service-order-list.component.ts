import { ExportService } from "@core/services/export.service";
import { ExportButtonComponent } from "@shared/components/export-button/export-button.component";
import { CsvColumn, csvDate, csvMoney } from "@shared/utils/csv-export.util";
import {
  AfterViewChecked,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { CommonModule, CurrencyPipe, DatePipe } from "@angular/common";
import { RouterLink } from "@angular/router";
import { FormsModule } from "@angular/forms";
import { TableModule, TableLazyLoadEvent } from "primeng/table";
import { ButtonModule } from "primeng/button";
import { DropdownModule } from "primeng/dropdown";
import { TagModule } from "primeng/tag";
import { ToastModule } from "primeng/toast";
import { TooltipModule } from "primeng/tooltip";
import { ConfirmDialogModule } from "primeng/confirmdialog";
import { ConfirmationService, MessageService } from "primeng/api";
import { Observable, Subject, catchError, map, merge, of, switchMap, tap } from "rxjs";
import {
  FilterState,
  TableFilterComponent,
} from "@shared/components/table-filter/table-filter.component";
import { TableActionsComponent } from "@shared/components/table-actions/table-actions.component";
import { ActiveFiltersComponent } from "@shared/components/active-filters/active-filters.component";
import { EntityFilterComponent } from "@shared/components/entity-filter/entity-filter.component";
import { PeriodFilterComponent } from "@shared/components/period-filter/period-filter.component";
import {
  ServiceOrderService,
  ServiceOrder,
  ServiceOrderStatus,
} from "../../../core/services/service-order.service";
import { PermissionService } from "../../../core/auth/permission.service";
import { Mechanic, UserService } from "../../../core/services/user.service";
import { PaymentStatus } from "../../../core/services/payment.service";
import { Client, ClientService } from "../../../core/services/client.service";
import { Vehicle, VehicleService } from "../../../core/services/vehicle.service";
import { Product, ProductService } from "../../../core/services/product.service";
import { PaymentStatusTagComponent } from "@shared/components/payment-status-tag/payment-status-tag.component";
import {
  PAYMENT_STATUS_FILTER_OPTIONS,
  PAYMENT_STATUS_LABELS,
} from "@shared/utils/payment.util";
import { Page } from "@shared/types/Page";
import { Severity } from "@shared/types/Severity";
import {
  SERVICE_ORDER_STATUS_LABELS,
  SERVICE_ORDER_STATUS_SEVERITIES,
} from "@shared/utils/service-order-status.util";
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
  ACTIVE_SERVICE_ORDER_STATUSES,
  SERVICE_ORDER_LIST_CONFIG,
  ServiceOrderListFilters,
} from "./service-order-list.filters";
import { ServiceOrderBoardComponent } from "../service-order-board/service-order-board.component";

type OrderListState = ListState<ServiceOrderListFilters>;
type FilterKey = keyof ServiceOrderListFilters;

const BASIC_FILTER_KEYS: readonly FilterKey[] = ["search", "status", "paymentStatus"];

@Component({
  selector: "app-service-order-list",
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
    ToastModule,
    TooltipModule,
    ConfirmDialogModule,
    CurrencyPipe,
    DatePipe,
    TableFilterComponent,
    TableActionsComponent,
    PaymentStatusTagComponent,
    ActiveFiltersComponent,
    EntityFilterComponent,
    PeriodFilterComponent,
    ServiceOrderBoardComponent,
  ],
  providers: [ConfirmationService, MessageService],
  templateUrl: "./service-order-list.component.html",
})
export class ServiceOrderListComponent implements OnInit, AfterViewChecked {
  private readonly exportService = inject(ExportService);
  readonly exportCsv = () => {
    const state = this.state();
    const query = { ...this.effectiveFilters(state.filters), sort: state.sort };
    const columns: CsvColumn<ServiceOrder>[] = [
      { header: "OS", value: row => row.id },
      { header: "Cliente", value: row => row.clientName },
      { header: "Placa", value: row => row.vehiclePlate },
      { header: "Modelo", value: row => row.vehicleModel },
      { header: "Responsável", value: row => row.responsibleName },
      { header: "Status", value: row => row.status ? SERVICE_ORDER_STATUS_LABELS[row.status] : '' },
      ...(this.permissions.can().viewPayments ? [{ header: "Pagamento", value: (row: ServiceOrder) => row.paymentStatus ? PAYMENT_STATUS_LABELS[row.paymentStatus] : '' }] : []),
      { header: "Cancelamento solicitado", value: row => row.cancellationRequestPending ?? false },
      ...(this.permissions.can().viewPayments ? [{ header: "Restante", value: (row: ServiceOrder) => row.paymentStatus === "PARTIAL" ? csvMoney(row.remainingAmount) : "" }] : []),
      { header: "Total", value: row => csvMoney(row.totalAmount) },
      { header: "Cadastro", value: row => csvDate(row.createdAt) },
      { header: "Conclusão", value: row => csvDate(row.completedAt) },
    ];
    return this.exportService.export("ordens-de-servico", (page, size) => this.serviceOrderService.findAll({ ...query, page, size }), columns);
  };

  private readonly destroyRef = inject(DestroyRef);
  private readonly clientService = inject(ClientService);
  private readonly vehicleService = inject(VehicleService);
  private readonly productService = inject(ProductService);

  readonly listState = new UrlListState(SERVICE_ORDER_LIST_CONFIG);
  private readonly tableAdapter = new ListTableAdapter(
    this.listState,
    SERVICE_ORDER_LIST_CONFIG.sortable,
  );

  orders = signal<ServiceOrder[]>([]);
  loading = signal(false);
  totalRecords = signal(0);

  readonly state = this.listState.state;
  readonly isBoard = computed(() => this.state().view === "board" || this.state().view === "active");
  readonly isActiveBoard = computed(() => this.state().view === "active");
  readonly first = computed(() => this.state().page * this.state().size);
  readonly sortOrder = computed(() => tableSortOrder(this.state().sort));

  readonly filters = computed(() => this.effectiveFilters(this.state().filters));

  readonly clientSelection = new EntitySelection<Client>({
    fetchById: (id) => this.clientService.findById(id),
    labelOf: (client) => client.name,
  });
  readonly vehicleSelection = new EntitySelection<Vehicle>({
    fetchById: (id) => this.vehicleService.findById(id),
    labelOf: (vehicle) => `${vehicle.licensePlate} – ${vehicle.brand} ${vehicle.model}`,
  });
  readonly productSelection = new EntitySelection<Product>({
    fetchById: (id) => this.productService.findById(id),
    labelOf: (product) => product.name,
  });

  readonly searchClients = (term: string): Observable<EntityOption<Client>[]> =>
    this.clientService
      .search(term, true)
      .pipe(map((clients) => clients.map((client) => this.clientSelection.toOption(client))));

  readonly searchVehicles = (term: string): Observable<EntityOption<Vehicle>[]> =>
    this.vehicleService
      .search(term, this.filters().clientId)
      .pipe(map((vehicles) => vehicles.map((vehicle) => this.vehicleSelection.toOption(vehicle))));

  readonly searchProducts = (term: string): Observable<EntityOption<Product>[]> =>
    this.productService
      .search(term, true)
      .pipe(map((products) => products.map((product) => this.productSelection.toOption(product))));

  private readonly mechanics = signal<Mechanic[]>([]);
  private readonly reloadRequests = new Subject<void>();

  readonly responsibleOptions = computed(() => [
    { label: "Todos os responsáveis", value: null as number | null },
    ...this.mechanics().map((mechanic) => ({
      label: mechanic.name,
      value: mechanic.id as number | null,
    })),
  ]);

  readonly cancellationOptions: { label: string; value: boolean | null }[] = [
    { label: "Todas as solicitações", value: null },
    { label: "Cancelamento solicitado", value: true },
    { label: "Sem solicitação pendente", value: false },
  ];

  readonly paymentStatusOptions = PAYMENT_STATUS_FILTER_OPTIONS;

  readonly statusOptions: { label: string; value: ServiceOrderStatus | null }[] = [
    { label: "Todos os Status", value: null },
    { label: "Orçamentos", value: "QUOTE" },
    { label: "Abertas", value: "OPEN" },
    { label: "Em Andamento", value: "IN_PROGRESS" },
    { label: "Aguardando Peças", value: "WAITING_PARTS" },
    { label: "Concluídas", value: "COMPLETED" },
    { label: "Canceladas", value: "CANCELLED" },
    { label: "Recusadas", value: "REJECTED" },
  ];

  readonly activeStatusOptions = this.statusOptions.filter(option =>
    option.value === null || ACTIVE_SERVICE_ORDER_STATUSES.includes(option.value));

  readonly chips = computed<ActiveFilterChip<FilterKey>[]>(() => {
    const filters = this.filters();
    return presentChips<FilterKey>([
      valueChip("search", "Busca", filters.search),
      valueChip(
        "status",
        "Status",
        filters.status && SERVICE_ORDER_STATUS_LABELS[filters.status],
      ),
      valueChip(
        "paymentStatus",
        "Pagamento",
        filters.paymentStatus && PAYMENT_STATUS_LABELS[filters.paymentStatus],
      ),
      ...this.advancedChips(filters),
    ]);
  });

  readonly advancedFilterCount = computed(
    () => this.chips().filter((chip) => !BASIC_FILTER_KEYS.includes(chip.id as FilterKey)).length,
  );

  constructor(
    private serviceOrderService: ServiceOrderService,
    private confirmationService: ConfirmationService,
    private messageService: MessageService,
    private userService: UserService,
    readonly permissions: PermissionService,
  ) {}

  ngOnInit(): void {
    this.loadMechanics();
    merge(
      this.listState.changes.pipe(tap((state) => this.applyState(state))),
      this.reloadRequests.pipe(map(() => this.state())),
    )
      .pipe(
        switchMap((state) => state.view === "board" || state.view === "active" ? of(null) : this.fetchOrders(state)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((response) => this.showPage(response));
  }

  ngAfterViewChecked(): void {
    this.tableAdapter.viewChecked();
  }

  private loadMechanics(): void {
    this.userService.findMechanics().subscribe({
      next: (mechanics) => this.mechanics.set(mechanics),
      error: () => this.mechanics.set([]),
    });
  }

  private applyState(state: OrderListState): void {
    this.tableAdapter.stateApplied();
    this.clientSelection.sync(this.permissions.can().viewClients ? state.filters.clientId : null);
    this.vehicleSelection.sync(state.filters.vehicleId);
    this.productSelection.sync(state.filters.productId);
  }

  private fetchOrders(state: OrderListState): Observable<Page<ServiceOrder> | null> {
    this.loading.set(true);
    return this.serviceOrderService
      .findAll({ ...this.effectiveFilters(state.filters), page: state.page, size: state.size, sort: state.sort })
      .pipe(
        catchError(() => {
          this.loading.set(false);
          this.messageService.add({
            severity: "error",
            summary: "Erro",
            detail: "Não foi possível carregar as ordens de serviço",
          });
          return of(null);
        }),
      );
  }

  private showPage(response: Page<ServiceOrder> | null): void {
    if (!response) return;
    this.orders.set(response.content);
    this.totalRecords.set(response.totalElements);
    this.loading.set(false);
    const beyondLastPage = response.content.length === 0 && response.totalElements > 0;
    if (beyondLastPage) this.listState.goToPage(Math.max(response.totalPages - 1, 0));
  }

  private effectiveFilters(filters: ServiceOrderListFilters): ServiceOrderListFilters {
    return {
      ...filters,
      status: this.isActiveBoard() && filters.status && !ACTIVE_SERVICE_ORDER_STATUSES.includes(filters.status)
        ? null : filters.status,
      paymentStatus: this.permissions.can().viewPayments ? filters.paymentStatus : null,
      clientId: this.permissions.can().viewClients ? filters.clientId : null,
    };
  }

  private advancedChips(filters: ServiceOrderListFilters): (ActiveFilterChip<FilterKey> | null)[] {
    return [
      valueChip(
        "responsibleId",
        "Responsável",
        filters.responsibleId !== null ? this.responsibleName(filters.responsibleId) : null,
      ),
      valueChip(
        "cancellationRequested",
        "Cancelamento",
        filters.cancellationRequested === null
          ? null
          : filters.cancellationRequested
            ? "Solicitado"
            : "Sem solicitação pendente",
      ),
      periodChip(
        "Abertura",
        { from: filters.createdFrom, to: filters.createdTo },
        "createdFrom",
        "createdTo",
      ),
      periodChip(
        "Conclusão",
        { from: filters.completedFrom, to: filters.completedTo },
        "completedFrom",
        "completedTo",
      ),
      periodChip(
        "Previsão de entrega",
        { from: filters.expectedFrom, to: filters.expectedTo },
        "expectedFrom",
        "expectedTo",
      ),
      valueChip("clientId", "Cliente", filters.clientId !== null ? this.clientSelection.label() : null),
      valueChip("vehicleId", "Veículo", filters.vehicleId !== null ? this.vehicleSelection.label() : null),
      valueChip("productId", "Produto", filters.productId !== null ? this.productSelection.label() : null),
    ];
  }

  private responsibleName(id: number): string {
    return this.mechanics().find((mechanic) => mechanic.id === id)?.name ?? `#${id}`;
  }

  onTableLazyLoad(event: TableLazyLoadEvent): void {
    this.tableAdapter.handle(event);
  }

  setView(board: boolean): void {
    this.listState.setView(board ? "board" : undefined);
  }

  showActiveOrders(): void {
    this.listState.setView("active", { status: null });
  }

  showAllCompleted(): void {
    this.listState.setView(undefined, { status: "COMPLETED" });
  }

  onFilter(filter: FilterState<ServiceOrderStatus, PaymentStatus>): void {
    this.listState.patch({
      search: filter.search.trim() || null,
      status: filter.active,
      paymentStatus: filter.secondary ?? null,
    });
  }

  onResponsibleChange(responsibleId: number | null): void {
    this.listState.patch({ responsibleId });
  }

  onCancellationChange(cancellationRequested: boolean | null): void {
    this.listState.patch({ cancellationRequested });
  }

  onCreatedPeriodChange(range: DateRange): void {
    this.listState.patch({ createdFrom: range.from, createdTo: range.to });
  }

  onCompletedPeriodChange(range: DateRange): void {
    this.listState.patch({ completedFrom: range.from, completedTo: range.to });
  }

  onExpectedPeriodChange(range: DateRange): void {
    this.listState.patch({ expectedFrom: range.from, expectedTo: range.to });
  }

  onClientChange(option: EntityOption<Client> | null): void {
    this.clientSelection.choose(option);
    const vehicleClientId = this.vehicleSelection.entity()?.clientId ?? null;
    const keepsVehicle = option === null || vehicleClientId === option.id;
    if (!keepsVehicle) this.vehicleSelection.choose(null);
    this.listState.patch({
      clientId: option?.id ?? null,
      ...(keepsVehicle ? {} : { vehicleId: null }),
    });
  }

  onVehicleChange(option: EntityOption<Vehicle> | null): void {
    this.vehicleSelection.choose(option);
    this.listState.patch({ vehicleId: option?.id ?? null });
  }

  onProductChange(option: EntityOption<Product> | null): void {
    this.productSelection.choose(option);
    this.listState.patch({ productId: option?.id ?? null });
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

  confirmCancel(order: ServiceOrder): void {
    this.confirmationService.confirm({
      message: `Deseja realmente cancelar a OS #${order.id}?`,
      header: "Cancelar Ordem de Serviço",
      icon: "pi pi-exclamation-triangle",
      acceptLabel: "Sim, cancelar",
      rejectLabel: "Não",
      accept: () => this.cancelOrder(order),
    });
  }

  cancelOrder(order: ServiceOrder): void {
    this.serviceOrderService.changeStatus(order.id!, "CANCELLED").subscribe({
      next: () => {
        this.messageService.add({
          severity: "success",
          summary: "Sucesso",
          detail: "OS cancelada com sucesso",
        });
        this.refresh();
      },
      error: (err) => {
        this.messageService.add({
          severity: "error",
          summary: "Erro",
          detail: err.error?.message || "Não foi possível cancelar a OS",
        });
      },
    });
  }

  getStatusLabel(status: string): string {
    return SERVICE_ORDER_STATUS_LABELS[status as ServiceOrderStatus] ?? status;
  }

  getStatusSeverity(status: string): Severity {
    return SERVICE_ORDER_STATUS_SEVERITIES[status as ServiceOrderStatus] ?? "info";
  }

  canCancel(order: ServiceOrder): boolean {
    return (
      order.status === "QUOTE" ||
      order.status === "OPEN" ||
      order.status === "IN_PROGRESS" ||
      order.status === "WAITING_PARTS"
    );
  }
}
