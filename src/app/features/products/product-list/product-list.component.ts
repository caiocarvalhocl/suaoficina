import { ExportService } from "@core/services/export.service";
import { ExportButtonComponent } from "@shared/components/export-button/export-button.component";
import { CsvColumn, csvMoney } from "@shared/utils/csv-export.util";
import { HttpErrorResponse } from "@angular/common/http";
import { escapeHtml } from "@shared/utils/escape-html.util";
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
import { CommonModule, CurrencyPipe } from "@angular/common";
import { RouterLink } from "@angular/router";
import { FormsModule } from "@angular/forms";
import { TableModule, TableLazyLoadEvent } from "primeng/table";
import { ButtonModule } from "primeng/button";
import { InputTextModule } from "primeng/inputtext";
import { DropdownModule } from "primeng/dropdown";
import { TagModule } from "primeng/tag";
import { ConfirmDialogModule } from "primeng/confirmdialog";
import { ToastModule } from "primeng/toast";
import { TooltipModule } from "primeng/tooltip";
import { ConfirmationService, MessageService } from "primeng/api";
import { Observable, Subject, catchError, map, merge, of, switchMap, tap } from "rxjs";
import {
  MovementType,
  Product,
  ProductService,
  StockSituation,
} from "../../../core/services/product.service";
import { Category, CategoryService } from "../../../core/services/category.service";
import { Severity } from "@shared/types/Severity";
import { Page } from "@shared/types/Page";
import { PermissionService } from "@core/auth/permission.service";
import { TableActionsComponent } from "@shared/components/table-actions/table-actions.component";
import {
  FilterState,
  TableFilterComponent,
} from "@shared/components/table-filter/table-filter.component";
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
import {
  MOVEMENT_TYPE_LABELS,
  MOVEMENT_TYPE_OPTIONS,
  PRODUCT_LIST_CONFIG,
  ProductListFilters,
  STOCK_SITUATION_LABELS,
  STOCK_SITUATION_OPTIONS,
} from "./product-list.filters";

type ProductListState = ListState<ProductListFilters>;
type FilterKey = keyof ProductListFilters;

const BASIC_FILTER_KEYS: readonly FilterKey[] = ["search", "active", "stockSituation"];
const CATEGORY_OPTIONS_SIZE = 100;

@Component({
  selector: "app-product-list",
  standalone: true,
  imports: [
    ExportButtonComponent,
    CommonModule,
    RouterLink,
    FormsModule,
    TableModule,
    ButtonModule,
    InputTextModule,
    DropdownModule,
    TagModule,
    ConfirmDialogModule,
    ToastModule,
    TooltipModule,
    CurrencyPipe,
    TableActionsComponent,
    TableFilterComponent,
    ActiveFiltersComponent,
    PeriodFilterComponent,
  ],
  providers: [ConfirmationService, MessageService],
  templateUrl: "./product-list.component.html",
})
export class ProductListComponent implements OnInit, AfterViewChecked {
  private readonly exportService = inject(ExportService);
  readonly exportCsv = () => {
    const state = this.state();
    const query = { ...state.filters, sort: state.sort };
    const columns: CsvColumn<Product>[] = [
      { header: "Nome", value: row => row.name },
      { header: "Código de barras", value: row => row.barcode },
      { header: "Categoria", value: row => row.categoryName },
      ...(this.permissions.can().viewProductCost ? [{ header: "Preço custo", value: (row: Product) => csvMoney(row.costPrice) }] : []),
      { header: "Preço venda", value: row => csvMoney(row.salePrice) },
      { header: "Estoque", value: row => row.stockQuantity },
      { header: "Unidade", value: row => row.unit },
      { header: "Estoque baixo", value: row => row.lowStock ?? false },
      { header: "Status", value: row => row.active ? 'Ativo' : 'Inativo' },
    ];
    return this.exportService.export("produtos", (page, size) => this.productService.findAll({ ...query, page, size }), columns);
  };

  private readonly destroyRef = inject(DestroyRef);
  private readonly productService = inject(ProductService);
  private readonly categoryService = inject(CategoryService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  readonly permissions = inject(PermissionService);

  readonly listState = new UrlListState(PRODUCT_LIST_CONFIG);
  private readonly tableAdapter = new ListTableAdapter(
    this.listState,
    PRODUCT_LIST_CONFIG.sortable,
  );

  products = signal<Product[]>([]);
  loading = signal(false);
  totalRecords = signal(0);
  lowStockCount = signal(0);

  readonly state = this.listState.state;
  readonly filters = computed(() => this.state().filters);
  readonly first = computed(() => this.state().page * this.state().size);
  readonly sortOrder = computed(() => tableSortOrder(this.state().sort));

  private readonly categories = signal<Category[]>([]);
  private readonly reloadRequests = new Subject<void>();

  readonly stockSituationOptions = STOCK_SITUATION_OPTIONS;
  readonly movementTypeOptions = MOVEMENT_TYPE_OPTIONS;

  readonly categoryOptions = computed(() => [
    { label: "Todas as categorias", value: null as number | null },
    ...this.categories().map((category) => ({
      label: category.active === false ? `${category.name} (inativa)` : category.name,
      value: category.id as number | null,
    })),
  ]);

  readonly chips = computed<ActiveFilterChip<FilterKey>[]>(() => {
    const filters = this.filters();
    return presentChips<FilterKey>([
      valueChip("search", "Busca", filters.search),
      valueChip(
        "active",
        "Status",
        filters.active === null ? null : filters.active ? "Ativo" : "Inativo",
      ),
      valueChip(
        "stockSituation",
        "Estoque",
        filters.stockSituation && STOCK_SITUATION_LABELS[filters.stockSituation],
      ),
      valueChip(
        "categoryId",
        "Categoria",
        filters.categoryId !== null ? this.categoryName(filters.categoryId) : null,
      ),
      valueChip(
        "movementType",
        "Tipo de movimentação",
        filters.movementType && MOVEMENT_TYPE_LABELS[filters.movementType],
      ),
      periodChip(
        "Período da movimentação",
        { from: filters.movementFrom, to: filters.movementTo },
        "movementFrom",
        "movementTo",
      ),
    ]);
  });

  readonly advancedFilterCount = computed(
    () => this.chips().filter((chip) => !BASIC_FILTER_KEYS.includes(chip.id as FilterKey)).length,
  );

  get stockLinkLabel(): string {
    return this.permissions.can().moveStock
      ? "Movimentar Estoque"
      : "Ver Histórico de Estoque";
  }

  ngOnInit(): void {
    this.loadCategories();
    this.loadLowStockCount();
    merge(
      this.listState.changes.pipe(tap(() => this.tableAdapter.stateApplied())),
      this.reloadRequests.pipe(map(() => this.state())),
    )
      .pipe(
        switchMap((state) => this.fetchProducts(state)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((response) => this.showPage(response));
  }

  ngAfterViewChecked(): void {
    this.tableAdapter.viewChecked();
  }

  private loadCategories(): void {
    this.categoryService.findAll(0, CATEGORY_OPTIONS_SIZE).subscribe({
      next: (page) => this.categories.set(page.content),
      error: () => this.categories.set([]),
    });
  }

  loadLowStockCount(): void {
    this.productService.countLowStock().subscribe({
      next: (response) => this.lowStockCount.set(response.count),
    });
  }

  private fetchProducts(state: ProductListState): Observable<Page<Product> | null> {
    this.loading.set(true);
    return this.productService
      .findAll({ ...state.filters, page: state.page, size: state.size, sort: state.sort })
      .pipe(
        catchError(() => {
          this.loading.set(false);
          this.messageService.add({
            severity: "error",
            summary: "Erro",
            detail: "Não foi possível carregar os produtos",
          });
          return of(null);
        }),
      );
  }

  private showPage(response: Page<Product> | null): void {
    if (!response) return;
    this.products.set(response.content);
    this.totalRecords.set(response.totalElements);
    this.loading.set(false);
    const beyondLastPage = response.content.length === 0 && this.state().page > 0;
    if (beyondLastPage) this.listState.goToPage(Math.max(response.totalPages - 1, 0));
  }

  private categoryName(id: number): string {
    return this.categories().find((category) => category.id === id)?.name ?? `#${id}`;
  }

  onTableLazyLoad(event: TableLazyLoadEvent): void {
    this.tableAdapter.handle(event);
  }

  onFilter(filter: FilterState<boolean, StockSituation>): void {
    this.listState.patch({
      search: filter.search.trim() || null,
      active: filter.active,
      stockSituation: filter.secondary ?? null,
    });
  }

  onCategoryChange(categoryId: number | null): void {
    this.listState.patch({ categoryId });
  }

  onMovementTypeChange(movementType: MovementType | null): void {
    this.listState.patch({ movementType });
  }

  onMovementPeriodChange(range: DateRange): void {
    this.listState.patch({ movementFrom: range.from, movementTo: range.to });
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

  confirmDelete(product: Product): void {
    if (!this.permissions.can().editCatalog || product.id === undefined) return;
    this.confirmationService.confirm({
      header: "Excluir produto?",
      message: `Esta ação é permanente e não pode ser desfeita. ${escapeHtml(product.name)} será removido. Se houver histórico, prefira desativar.`,
      icon: "pi pi-exclamation-triangle",
      rejectLabel: "Cancelar",
      acceptLabel: "Excluir",
      defaultFocus: "reject",
      rejectButtonStyleClass: "p-button-text p-button-secondary",
      acceptButtonStyleClass: "p-button-danger",
      accept: () => this.deleteProduct(product.id!),
    });
  }

  private deleteProduct(id: number): void {
    this.productService.delete(id).subscribe({
      next: () => {
        this.messageService.add({
          severity: "success",
          summary: "Sucesso",
          detail: "Produto excluído com sucesso.",
        });
        this.refresh();
        this.loadLowStockCount();
      },
      error: (error: HttpErrorResponse) => {
        const conflict = error.status === 409;
        const knownError = conflict || error.status === 400 || error.status === 404;
        this.messageService.add({
          severity: conflict ? "warn" : "error",
          summary: conflict ? "Atenção" : "Erro",
          detail: (knownError && error.error?.message) || "Não foi possível excluir o produto",
        });
      },
    });
  }

  confirmToggleStatus(product: Product): void {
    const action = product.active ? "desativar" : "ativar";
    this.confirmationService.confirm({
      message: `Deseja realmente ${action} o produto "${escapeHtml(product.name)}"?`,
      header: "Confirmar",
      icon: "pi pi-exclamation-triangle",
      acceptLabel: `Sim, ${action}`,
      rejectLabel: "Cancelar",
      rejectButtonStyleClass: "p-button-text p-button-secondary",
      acceptButtonStyleClass: "p-button-primary mx-2",
      accept: () => this.toggleStatus(product),
    });
  }

  toggleStatus(product: Product): void {
    this.productService.toggleStatus(product.id!).subscribe({
      next: () => {
        const action = product.active ? "desativado" : "ativado";
        this.messageService.add({
          severity: "success",
          summary: "Sucesso",
          detail: `Produto ${action} com sucesso`,
        });
        this.refresh();
        this.loadLowStockCount();
      },
      error: () => {
        this.messageService.add({
          severity: "error",
          summary: "Erro",
          detail: "Não foi possível alterar o status",
        });
      },
    });
  }

  getStockSeverity(product: Product): Severity {
    if (product.lowStock) return "danger";
    if (product.stockQuantity! <= product.minimumStock! * 2) return "warning";
    return "success";
  }
}
