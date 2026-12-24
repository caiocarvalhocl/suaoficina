import { ServiceCatalogItem, ServiceCatalogService } from "@core/services/service-catalog.service";
import { buildWhatsAppLink } from "@shared/utils/whatsapp.util";
import { isPositiveRouteId } from "@shared/utils/route-id.util";
import { escapeHtml } from "@shared/utils/escape-html.util";
import { Component, OnInit, computed, signal, ViewChild, inject } from "@angular/core";
import { CommonModule, CurrencyPipe, DatePipe } from "@angular/common";
import { FormControl, FormGroup, FormsModule, NgForm, ReactiveFormsModule, Validators } from "@angular/forms";
import {
  Observable,
  catchError,
  finalize,
  map,
  of,
  switchMap,
} from "rxjs";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { CalendarModule } from "primeng/calendar";
import { acceptsPayments } from "@shared/utils/payment.util";
import { FUEL_LEVEL_OPTIONS, localDateTime } from "@shared/utils/service-order-checklist.util";
import { InputTextModule } from "primeng/inputtext";
import { InputTextareaModule } from "primeng/inputtextarea";
import { InputNumberModule } from "primeng/inputnumber";
import { DropdownModule } from "primeng/dropdown";
import { AutoCompleteModule } from "primeng/autocomplete";
import { ButtonModule } from "primeng/button";
import { TableModule } from "primeng/table";
import { TagModule } from "primeng/tag";
import { CardModule } from "primeng/card";
import { DividerModule } from "primeng/divider";
import { ToastModule } from "primeng/toast";
import { ConfirmDialogModule } from "primeng/confirmdialog";
import { DialogModule } from "primeng/dialog";
import { ConfirmationService, MessageService } from "primeng/api";
import { FormFieldComponent } from "@shared/components/form-field/form-field.component";
import { PrintService } from "../../../core/services/print.service";
import { WorkshopService } from "@core/services/workshop.service";
import { WorkshopIdentity, WORKSHOP } from "@core/config/workshop";
import { ServiceOrderPrintComponent } from "../service-order-print/service-order-print.component";
import { ServiceOrderCancellationComponent } from "../service-order-cancellation/service-order-cancellation.component";
import { ServiceOrderPaymentsComponent } from "../service-order-payments/service-order-payments.component";
import { OrderFiscalDocumentsComponent } from "../../fiscal/order-fiscal-documents.component";
import { ServiceOrderCostComponent } from "../service-order-cost/service-order-cost.component";
import {
  FuelLevel,
  ServiceOrderService,
  ServiceOrder,
  ServiceOrderDecision,
  ServiceOrderDecisionType,
  ServiceOrderItem,
  ServiceOrderStatus,
  QuoteLink,
  QuoteLinkState,
  QuoteLinkStatus,
} from "../../../core/services/service-order.service";
import { PermissionService } from "../../../core/auth/permission.service";
import { UserService, Mechanic } from "../../../core/services/user.service";
import { ClientService, Client } from "../../../core/services/client.service";
import {
  VehicleService,
  Vehicle,
} from "../../../core/services/vehicle.service";
import {
  ProductService,
  Product,
} from "../../../core/services/product.service";
import { Severity } from "@shared/types/Severity";
import {
  SERVICE_ORDER_STATUS_LABELS,
  SERVICE_ORDER_STATUS_SEVERITIES,
} from "@shared/utils/service-order-status.util";
import { canChangeStatus } from "@shared/utils/service-order-transitions.util";
import { FocusOnCreateDirective } from "@shared/directives/focus-on-create.directive";
import { RemoteLookup } from "@shared/utils/remote-lookup";
import {
  AutoCompleteCompleteEvent,
  AutoCompleteSelectEvent,
} from "primeng/autocomplete";
import {
  applyFieldErrors,
  describeApiError,
} from "@shared/utils/api-error.util";

const ORDER_FIELD_ALIASES = { clientId: "client" };

const REJECTION_REASON_MAX_LENGTH = 255;

const DECISION_LABELS: Record<ServiceOrderDecisionType, string> = {
  APPROVED: "Aprovado",
  REJECTED: "Recusado",
};

interface QuotedTerms {
  clientId: number;
  vehicleId: number;
  discountAmount: number;
}

@Component({
  selector: "app-service-order-form",
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    CalendarModule,
    RouterLink,
    InputTextModule,
    InputTextareaModule,
    InputNumberModule,
    DropdownModule,
    AutoCompleteModule,
    ButtonModule,
    TableModule,
    TagModule,
    CardModule,
    DividerModule,
    ToastModule,
    ConfirmDialogModule,
    DialogModule,
    CurrencyPipe,
    DatePipe,
    FormFieldComponent,
    FocusOnCreateDirective,
    ServiceOrderPrintComponent,
    ServiceOrderCancellationComponent,
    ServiceOrderPaymentsComponent,
    OrderFiscalDocumentsComponent,
    ServiceOrderCostComponent,
  ],
  providers: [ConfirmationService, MessageService],
  templateUrl: "./service-order-form.component.html",
})
export class ServiceOrderFormComponent implements OnInit {
  @ViewChild(NgForm) private form?: NgForm;

  order: ServiceOrder = {
    clientId: 0,
    vehicleId: 0,
    entryMileage: undefined,
    discountAmount: 0,
    notes: "",
    items: [],
  };

  readonly fuelLevels = FUEL_LEVEL_OPTIONS;
  readonly checklist = new FormGroup({
    reportedProblem: new FormControl<string | null>(null, Validators.maxLength(1000)),
    fuelLevel: new FormControl<FuelLevel | null>(null),
    accessories: new FormControl<string | null>(null, Validators.maxLength(255)),
    expectedDeliveryAt: new FormControl<Date | null>(null),
    warrantyDays: new FormControl<number | null>(null, [Validators.min(0), Validators.max(3650), Validators.pattern(/^\d+$/)]),
    warrantyTerms: new FormControl<string | null>(null, Validators.maxLength(1000)),
  });

  get canEditChecklist(): boolean {
    return this.canEditOrderData || (this.isEditing() && this.isEditable && this.permissions.canChangeOrder(this.order));
  }

  get canViewPayments(): boolean {
    return acceptsPayments(this.order) && this.permissions.can().viewPayments;
  }

  private syncChecklist(): void {
    this.checklist.reset({
      reportedProblem: this.order.reportedProblem ?? null,
      fuelLevel: this.order.fuelLevel ?? null,
      accessories: this.order.accessories ?? null,
      expectedDeliveryAt: this.order.expectedDeliveryAt ? new Date(this.order.expectedDeliveryAt) : null,
      warrantyDays: this.order.warrantyDays ?? null,
      warrantyTerms: this.order.warrantyTerms ?? null,
    });
    this.checklist.disable();
    if (this.canEditOrderData) {
      this.checklist.enable();
    } else if (this.canEditChecklist) {
      this.checklist.controls.reportedProblem.enable();
      this.checklist.controls.fuelLevel.enable();
    }
  }

  isEditing = signal(false);
  saving = signal(false);
  loading = signal(false);
  readonly workshopLoading = signal(false);
  readonly workshop = signal<WorkshopIdentity>(WORKSHOP);
  deciding = signal(false);
  private quoteLinkRequest = 0;
  readonly quoteLink = signal<QuoteLinkState | null>(null);
  readonly generatedQuoteLink = signal<QuoteLink | null>(null);
  readonly generatingQuoteLink = signal(false);
  readonly quoteLinkLabels: Record<QuoteLinkStatus, string> = {
    PENDING: "Pendente",
    APPROVED: "Aprovado pelo cliente",
    REJECTED: "Recusado pelo cliente",
    EXPIRED: "Expirado",
    REVOKED: "Revogado",
  };

  get canSendQuoteLink(): boolean {
    return this.canDecideQuote && !!this.order.id && (this.order.status === "QUOTE" || this.canDecideAddendum) &&
      !!this.order.items?.length && (this.order.totalAmount ?? 0) > 0;
  }

  get quoteWhatsAppLink(): string | null {
    const link = this.generatedQuoteLink();
    if (!link || !this.canDecideQuote || !this.permissions.can().viewClients || this.selectedClient?.id !== this.order.clientId) return null;
    const workshop = this.workshop().name;
    const subject = this.canDecideAddendum ? "aditivo" : "orçamento";
    const total = this.formatWhatsAppTotal(this.order.totalAmount);
    return buildWhatsAppLink(this.selectedClient?.phone, `Olá! ${workshop ? workshop + ": " : ""}Segue o ${subject} da OS #${this.order.id}. Total: ${total}. ${link.link}`);
  }

  readonly resendingNotification = signal(false);

  get canResendNotification(): boolean {
    return this.permissions.can().resendNotification && !!this.order.id &&
      this.order.status === "COMPLETED" && !this.order.completionNotifiedAt &&
      this.selectedClient?.id === this.order.clientId && !!this.selectedClient?.email?.trim();
  }

  resendNotification(): void {
    if (!this.canResendNotification || this.resendingNotification()) return;
    this.resendingNotification.set(true);
    this.serviceOrderService.resendNotification(this.order.id!).pipe(
      finalize(() => this.resendingNotification.set(false)),
    ).subscribe({
      next: () => this.messageService.add({ severity: "success", summary: "Reenvio solicitado" }),
      error: error => this.messageService.add({
        severity: "error", summary: "Erro", detail: describeApiError(error, "Não foi possível solicitar o reenvio"),
      }),
    });
  }

  get completionWhatsAppLink(): string | null {
    if (this.order.status !== "COMPLETED" || !this.permissions.can().viewClients || this.selectedClient?.id !== this.order.clientId) return null;
    const vehicle = this.clientVehicles.find(row => row.id === this.order.vehicleId);
    const model = this.order.vehicleModel || vehicle?.model || "";
    const plate = this.order.vehiclePlate || vehicle?.licensePlate || "";
    return buildWhatsAppLink(this.selectedClient?.phone, `Sua moto ${model} (${plate}) está pronta para retirada. Total: ${this.formatWhatsAppTotal(this.order.totalAmount)}. OS #${this.order.id}.`);
  }

  private formatWhatsAppTotal(total: number | undefined): string {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(total ?? 0);
  }

  private loadQuoteLink(id: number): void {
    if (!this.canDecideQuote) return;
    const request = ++this.quoteLinkRequest;
    this.serviceOrderService.getQuoteLink(id).subscribe({
      next: link => {
        if (request === this.quoteLinkRequest) this.quoteLink.set(link);
      },
      error: error => {
        if (request !== this.quoteLinkRequest) return;
        this.quoteLink.set(null);
        if (error.status !== 404) this.messageService.add({
          severity: "error", summary: "Erro", detail: "Não foi possível consultar o link do orçamento",
        });
      },
    });
  }

  confirmQuoteLink(): void {
    if (!this.canSendQuoteLink || this.generatingQuoteLink()) return;
    this.confirmationService.confirm({
      header: this.canDecideAddendum ? "Enviar aditivo ao cliente" : "Enviar orçamento ao cliente",
      message: this.canDecideAddendum
        ? "Deseja gerar um link para o cliente decidir sobre este aditivo?"
        : "Deseja gerar um link para o cliente decidir sobre este orçamento?",
      acceptLabel: "Sim",
      rejectLabel: "Não",
      accept: () => this.createQuoteLink(),
    });
  }

  private createQuoteLink(): void {
    if (!this.canSendQuoteLink || this.generatingQuoteLink()) return;
    this.generatingQuoteLink.set(true);
    this.serviceOrderService.createQuoteLink(this.order.id!).pipe(
      finalize(() => this.generatingQuoteLink.set(false)),
    ).subscribe({
      next: link => {
        this.quoteLinkRequest++;
        this.generatedQuoteLink.set(link);
        this.quoteLink.set({ status: "PENDING", expiresAt: link.expiresAt, decidedAt: null });
      },
      error: error => this.messageService.add({
        severity: "error", summary: "Erro", detail: describeApiError(error, "Não foi possível gerar o link"),
      }),
    });
  }

  async copyQuoteLink(): Promise<void> {
    const link = this.generatedQuoteLink();
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.link);
      this.messageService.add({ severity: "success", summary: "Link copiado" });
    } catch {
      this.messageService.add({ severity: "warn", summary: "Copie o link manualmente" });
    }
  }

  mechanics = signal<Mechanic[]>([]);
  private currentResponsible = signal<Mechanic | null>(null);
  responsibleOptions = computed(() => {
    const current = this.currentResponsible();
    const options = this.mechanics();
    return current && !options.some((mechanic) => mechanic.id === current.id)
      ? [...options, current]
      : options;
  });

  decisions = signal<ServiceOrderDecision[]>([]);
  rejectionReasonOfOrder = computed(
    () =>
      [...this.decisions()]
        .reverse()
        .find((decision) => decision.decision === "REJECTED" && decision.scope !== "ADDENDUM")?.reason ?? null,
  );

  readonly rejectionReasonMaxLength = REJECTION_REASON_MAX_LENGTH;
  showRejectDialog = false;
  rejectReason = "";

  private quotedTerms: QuotedTerms = {
    clientId: 0,
    vehicleId: 0,
    discountAmount: 0,
  };

  readonly clientLookup = new RemoteLookup<Client>((term) =>
    this.clientService.search(term),
  );
  readonly productLookup = new RemoteLookup<Product>((term) =>
    this.productService.search(term),
  );
  selectedClient: Client | null = null;

  clientVehicles: Vehicle[] = [];

  private readonly serviceCatalogService = inject(ServiceCatalogService);
  serviceCatalog = signal<ServiceCatalogItem[]>([]);
  private readonly linkedCatalog = signal<ServiceCatalogItem[]>([]);
  private readonly requestedCatalogIds = new Set<number>();
  showItemDialog = false;

  selectCatalogItem(id: number | null): void {
    this.newItem.serviceCatalogId = id ?? undefined;
    const item = this.serviceCatalog().find(entry => entry.id === id);
    if (item) {
      this.newItem.description = item.description || item.name;
      this.newItem.unitPrice = item.defaultPrice;
    }
  }

  catalogName(id: number): string {
    return this.serviceCatalog().find(item => item.id === id)?.name
      ?? this.linkedCatalog().find(item => item.id === id)?.name
      ?? "";
  }
  newItem: ServiceOrderItem = {
    type: "SERVICE",
    description: "",
    quantity: 1,
    unitPrice: 0,
  };
  selectedProduct: Product | null = null;
  barcode = "";
  lookingUpBarcode = signal(false);

  itemTypeOptions = [
    { label: "Serviço (mão de obra)", value: "SERVICE" },
    { label: "Peça / Produto", value: "PART" },
  ];

  constructor(
    private serviceOrderService: ServiceOrderService,
    private clientService: ClientService,
    private vehicleService: VehicleService,
    private productService: ProductService,
    private messageService: MessageService,
    private confirmationService: ConfirmationService,
    private printService: PrintService,
    private workshopService: WorkshopService,
    private userService: UserService,
    readonly permissions: PermissionService,
    private route: ActivatedRoute,
    private router: Router,
  ) {}

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get("id");
    if (id !== null && !isPositiveRouteId(id)) {
      this.orderNotFound();
      return;
    }
    this.serviceCatalogService.findAllActive().subscribe({
      next: items => this.serviceCatalog.set(items),
      error: () => this.serviceCatalog.set([]),
    });
    if (this.permissions.can().manageOrders) {
      this.loadMechanics();
    }
    this.syncChecklist();
    if (id !== null) {
      this.isEditing.set(true);
      this.loadOrder(+id);
      this.workshopLoading.set(true);
      this.workshopService.get().pipe(
        finalize(() => this.workshopLoading.set(false)),
      ).subscribe({
        next: (settings) => this.workshop.set(settings),
        error: () => this.workshop.set(WORKSHOP),
      });
    }
  }

  loadOrder(id: number): void {
    this.loading.set(true);
    this.serviceOrderService.findById(id).subscribe({
      next: (order) => {
        this.applyOrder(order);
        this.loadDecisions(id);
        if (order.clientId && this.permissions.can().viewClients) {
          this.clientService.findById(order.clientId).subscribe({
            next: (client) => {
              this.selectedClient = client;
              this.loadClientVehicles(client.id!, true);
            },
          });
        }
        this.loading.set(false);
      },
      error: () => this.orderNotFound(),
    });
  }

  private orderNotFound(): void {
    this.messageService.add({
      severity: "error",
      summary: "Erro",
      detail: "OS não encontrada",
    });
    this.router.navigate(["/service-orders"]);
  }

  private loadMechanics(): void {
    this.userService.findMechanics().subscribe({
      next: (mechanics) => this.mechanics.set(mechanics),
      error: () => {
        this.mechanics.set([]);
        this.messageService.add({
          severity: "warn",
          summary: "Atenção",
          detail: "Não foi possível carregar os mecânicos",
        });
      },
    });
  }

  private applyOrder(order: ServiceOrder): void {
    this.order = order;
    for (const item of order.items ?? []) {
      const id = item.serviceCatalogId;
      if (id == null || this.catalogName(id) || this.requestedCatalogIds.has(id)) continue;
      this.requestedCatalogIds.add(id);
      this.serviceCatalogService.findById(id).subscribe({
        next: entry => this.linkedCatalog.update(items => [...items, entry]),
        error: () => undefined,
      });
    }
    this.syncChecklist();
    this.generatedQuoteLink.set(null);
    if (order.id) this.loadQuoteLink(order.id);
    this.currentResponsible.set(
      order.responsibleId != null
        ? { id: order.responsibleId, name: order.responsibleName ?? "" }
        : null,
    );
    this.quotedTerms = {
      clientId: order.clientId,
      vehicleId: order.vehicleId,
      discountAmount: order.discountAmount || 0,
    };
  }

  onCancellationChange(order: ServiceOrder): void {
    this.applyOrder(order);
  }

  private loadDecisions(orderId: number): void {
    this.serviceOrderService.findDecisions(orderId).subscribe({
      next: (decisions) => this.decisions.set(decisions),
      error: () => this.decisions.set([]),
    });
  }

  loadClientVehicles(clientId: number, includeInactive = false): void {
    this.vehicleService
      .findByClient(clientId, includeInactive)
      .pipe(
        map((vehicles) =>
          vehicles.filter(
            (v) => v.active !== false || v.id === this.order.vehicleId,
          ),
        ),
        switchMap((vehicles) => this.withOrderVehicle(vehicles)),
      )
      .subscribe((vehicles) => (this.clientVehicles = vehicles));
  }

  private withOrderVehicle(vehicles: Vehicle[]): Observable<Vehicle[]> {
    const vehicleId = this.order.vehicleId;
    if (!vehicleId || vehicles.some((v) => v.id === vehicleId)) {
      return of(vehicles);
    }
    return this.vehicleService.findById(vehicleId).pipe(
      map((vehicle) => [...vehicles, vehicle]),
      catchError(() => of(vehicles)),
    );
  }

  searchClients(event: Pick<AutoCompleteCompleteEvent, "query">): void {
    this.clientLookup.search(event.query);
  }

  onClientSelect(event: Pick<AutoCompleteSelectEvent, "value">): void {
    const client = event.value;
    this.order.clientId = client.id;
    this.order.vehicleId = 0;
    this.clientVehicles = [];
    this.loadClientVehicles(client.id);
  }

  onClientClear(): void {
    this.order.clientId = 0;
    this.order.vehicleId = 0;
    this.clientVehicles = [];
  }

  searchProducts(event: Pick<AutoCompleteCompleteEvent, "query">): void {
    this.productLookup.search(event.query);
  }

  onProductSelect(event: Pick<AutoCompleteSelectEvent, "value">): void {
    const product = event.value;
    this.newItem.productId = product.id;
    this.newItem.description = product.name;
    this.newItem.unitPrice = product.salePrice;
  }

  onProductChange(product: Product | string | null): void {
    if (!this.permissions.can().setPartPrice && (!product || typeof product === "string")) {
      this.newItem.productId = undefined;
    }
  }

  onBarcodeEnter(event: Event): void {
    event.preventDefault();
    const code = this.barcode.trim();
    if (!code || this.lookingUpBarcode()) return;

    this.lookingUpBarcode.set(true);
    this.productService
      .findByBarcode(code)
      .pipe(finalize(() => this.lookingUpBarcode.set(false)))
      .subscribe({
        next: (product) => this.applyScannedProduct(product),
        error: (err) => this.notifyBarcodeFailure(err, code),
      });
  }

  private applyScannedProduct(product: Product): void {
    if (product.active === false) {
      this.messageService.add({
        severity: "warn",
        summary: "Produto inativo",
        detail: `"${product.name}" está inativo e não pode ser adicionado à OS`,
      });
      return;
    }
    this.selectedProduct = product;
    this.onProductSelect({ value: product });
    this.barcode = "";
  }

  private notifyBarcodeFailure(err: { status?: number }, code: string): void {
    const notFound = err.status === 404;
    this.messageService.add({
      severity: notFound ? "warn" : "error",
      summary: notFound ? "Código não encontrado" : "Erro",
      detail: notFound
        ? `Nenhum produto cadastrado com o código ${code}`
        : "Não foi possível consultar o código de barras",
    });
  }

  openItemDialog(): void {
    this.newItem = {
      type: "SERVICE",
      description: "",
      quantity: 1,
      unitPrice: 0,
    };
    this.selectedProduct = null;
    this.barcode = "";
    this.showItemDialog = true;
  }

  onItemTypeChange(): void {
    this.newItem.serviceCatalogId = undefined;
    this.newItem.productId = undefined;
    this.newItem.description = "";
    this.newItem.unitPrice = 0;
    this.selectedProduct = null;
    this.barcode = "";
  }

  addItem(): void {
    if (
      !this.newItem.description ||
      this.newItem.unitPrice <= 0 ||
      this.newItem.quantity < 1
    ) {
      this.messageService.add({
        severity: "warn",
        summary: "Atenção",
        detail: "Preencha todos os campos do item",
      });
      return;
    }

    if (this.isEditing()) {
      this.persistNewItem();
    } else {
      this.order.items = this.order.items || [];
      this.order.items.push({
        ...this.newItem,
        totalPrice: this.newItem.unitPrice * this.newItem.quantity,
      });
      this.showItemDialog = false;
    }
  }

  private persistNewItem(): void {
    this.serviceOrderService.addItem(this.order.id!, this.newItem).subscribe({
      next: (updatedOrder) => {
        this.showItemDialog = false;
        this.applyChange(updatedOrder, "Item adicionado", true);
      },
      error: (err) => {
        this.messageService.add({
          severity: "error",
          summary: "Erro",
          detail: err.error?.message || "Não foi possível adicionar o item",
        });
      },
    });
  }

  confirmRemoveItem(item: ServiceOrderItem, index: number): void {
    this.confirmationService.confirm({
      message: `Remover "${escapeHtml(item.description)}" da OS?`,
      header: "Confirmar Remoção",
      icon: "pi pi-exclamation-triangle",
      acceptLabel: "Sim, remover",
      rejectLabel: "Cancelar",
      accept: () => this.removeItem(item, index),
    });
  }

  removeItem(item: ServiceOrderItem, index: number): void {
    if (this.isEditing() && item.id) {
      this.serviceOrderService.removeItem(this.order.id!, item.id).subscribe({
        next: (updatedOrder) => this.applyChange(updatedOrder, "Item removido", true),
        error: (err) => {
          this.messageService.add({
            severity: "error",
            summary: "Erro",
            detail: err.error?.message || "Não foi possível remover o item",
          });
        },
      });
    } else {
      this.order.items!.splice(index, 1);
    }
  }

  private applyChange(updatedOrder: ServiceOrder, detail: string, preserveChecklist = false): void {
    const draft = preserveChecklist && this.checklist.dirty ? this.checklist.value : null;
    this.applyOrder(updatedOrder);
    if (draft && this.canEditChecklist) {
      this.checklist.patchValue(draft);
      this.checklist.markAsDirty();
    }
    this.messageService.add({
      severity: "success",
      summary: "Sucesso",
      detail,
    });
  }

  canTransitionTo(status: ServiceOrderStatus): boolean {
    return canChangeStatus(this.order.status, status);
  }

  changeStatus(newStatus: ServiceOrderStatus): void {
    if (newStatus === "COMPLETED" && this.order.hasPendingAddendum) return;
    const labels: Record<string, string> = {
      IN_PROGRESS: "iniciar",
      COMPLETED: "concluir",
      WAITING_PARTS: "marcar como aguardando peças",
      CANCELLED: "cancelar",
    };

    this.confirmationService.confirm({
      message: `Deseja ${labels[newStatus]} esta OS?`,
      header: "Alterar Status",
      icon: "pi pi-exclamation-triangle",
      acceptLabel: "Sim",
      rejectLabel: "Não",
      accept: () => {
        this.serviceOrderService
          .changeStatus(this.order.id!, newStatus)
          .subscribe({
            next: (updatedOrder) => {
              this.applyOrder(updatedOrder);
              this.messageService.add({
                severity: "success",
                summary: "Sucesso",
                detail: "Status atualizado",
              });
            },
            error: (err) => {
              this.messageService.add({
                severity: "error",
                summary: "Erro",
                detail:
                  err.error?.message || "Não foi possível alterar o status",
              });
            },
          });
      },
    });
  }

  get canDecideAddendum(): boolean {
    return this.canDecideQuote && !!this.order.hasPendingAddendum &&
      !!this.order.approvedAt && (this.order.status === "OPEN" ||
        this.order.status === "IN_PROGRESS" || this.order.status === "WAITING_PARTS");
  }

  get approvedTermsLocked(): boolean {
    return !!this.order.approvedAt;
  }

  get discountReduced(): boolean {
    return this.approvedTermsLocked && (this.order.discountAmount || 0) < this.quotedTerms.discountAmount;
  }

  confirmApprove(): void {
    this.confirmationService.confirm({
      message: this.canDecideAddendum
        ? "Aprovar este aditivo? As peças pendentes serão baixadas do estoque."
        : "Aprovar este orçamento? A OS passa para Aberta e as peças serão baixadas do estoque.",
      header: this.canDecideAddendum ? "Aprovar aditivo" : "Aprovar Orçamento",
      icon: "pi pi-check-circle",
      acceptLabel: "Sim, aprovar",
      rejectLabel: "Não",
      accept: () => this.approve(),
    });
  }

  approve(): void {
    if (!this.canDecideQuote || this.deciding()) return;
    const addendum = this.canDecideAddendum;
    this.deciding.set(true);
    this.serviceOrderService
      .approve(this.order.id!)
      .pipe(finalize(() => this.deciding.set(false)))
      .subscribe({
        next: (updatedOrder) => {
          this.applyOrder(updatedOrder);
          this.loadDecisions(updatedOrder.id!);
          this.messageService.add({
            severity: "success",
            summary: "Sucesso",
            detail: addendum ? "Aditivo aprovado" :
              "Orçamento aprovado. A OS está aberta e as peças foram baixadas do estoque.",
          });
        },
        error: (err) => {
          this.messageService.add({
            severity: "error",
            summary: "Erro",
            detail: err.error?.message || "Não foi possível aprovar o orçamento",
          });
        },
      });
  }

  openRejectDialog(): void {
    this.rejectReason = "";
    this.showRejectDialog = true;
  }

  reject(): void {
    if (!this.canDecideQuote || this.deciding()) return;
    const addendum = this.canDecideAddendum;
    this.deciding.set(true);
    const reason = this.rejectReason.trim() || undefined;
    this.serviceOrderService
      .reject(this.order.id!, reason)
      .pipe(finalize(() => this.deciding.set(false)))
      .subscribe({
        next: (updatedOrder) => {
          this.showRejectDialog = false;
          this.applyOrder(updatedOrder);
          this.loadDecisions(updatedOrder.id!);
          this.messageService.add({
            severity: "success",
            summary: "Sucesso",
            detail: addendum ? "Aditivo recusado" : "Orçamento recusado",
          });
        },
        error: (err) => {
          this.messageService.add({
            severity: "error",
            summary: "Erro",
            detail: err.error?.message || "Não foi possível recusar o orçamento",
          });
        },
      });
  }

  onSubmit(): void {
    if (!this.canEditChecklist || this.checklist.invalid) {
      this.checklist.markAllAsTouched();
      return;
    }
    if (this.discountReduced) {
      this.messageService.add({ severity: "warn", summary: "Atenção", detail: "Em OS aprovada o desconto só pode ser aumentado." });
      return;
    }
    if (!this.order.clientId || !this.order.vehicleId) {
      this.messageService.add({
        severity: "warn",
        summary: "Atenção",
        detail: "Selecione cliente e veículo",
      });
      return;
    }

    this.save();
  }

  private save(): void {
    this.saving.set(true);
    const checklist = this.checklist.getRawValue();
    const request = {
      ...checklist,
      expectedDeliveryAt: this.canEditOrderData ? localDateTime(checklist.expectedDeliveryAt) : this.order.expectedDeliveryAt,
      clientId: this.order.clientId,
      vehicleId: this.order.vehicleId,
      responsibleId: this.order.responsibleId ?? null,
      entryMileage: this.order.entryMileage,
      notes: this.order.notes,
      discountAmount: this.order.discountAmount || 0,
      items: this.canEditOrderData ? this.order.items || [] : [],
    };

    const operation = this.isEditing()
      ? this.serviceOrderService.update(this.order.id!, request)
      : this.serviceOrderService.create(request);

    operation.subscribe({
      next: (savedOrder) => {
        if (!this.isEditing()) {
          this.messageService.add({
            severity: "success",
            summary: "Sucesso",
            detail: "Orçamento criado",
          });
          this.router.navigate(["/service-orders", savedOrder.id]);
        } else {
          this.applyChange(savedOrder, "OS atualizada!");
          this.saving.set(false);
        }
      },
      error: (err) => {
        const unmatched = applyFieldErrors({ controls: { ...this.form?.controls, ...this.checklist.controls } }, err, ORDER_FIELD_ALIASES);
        this.saving.set(false);
        this.messageService.add({
          severity: "error",
          summary: "Erro",
          detail: describeApiError(
            err,
            "Não foi possível salvar a OS",
            unmatched,
          ),
        });
      },
    });
  }

  get canPrint(): boolean {
    return this.isEditing() && !this.loading() && !!this.order.id;
  }

  print(): void {
    if (!this.workshopLoading()) this.printService.print();
  }

  get isEditable(): boolean {
    return (
      !this.isEditing() ||
      this.order.status === "QUOTE" ||
      this.order.status === "OPEN" ||
      this.order.status === "IN_PROGRESS"
    );
  }

  get canDecideQuote(): boolean {
    return this.permissions.can().decideQuote;
  }

  get canEditOrderData(): boolean {
    return this.permissions.can().manageOrders && this.isEditable;
  }

  get canEditItems(): boolean {
    const allowed = this.isEditing()
      ? this.permissions.canChangeOrder(this.order)
      : this.permissions.can().manageOrders;
    return allowed && this.isEditable;
  }

  get isReadOnlyForUser(): boolean {
    return (
      this.isEditing() &&
      !this.loading() &&
      !this.permissions.canChangeOrder(this.order)
    );
  }

  get canChangeStatus(): boolean {
    return (
      this.isEditing() &&
      this.permissions.canChangeOrder(this.order) &&
      (this.order.status === "QUOTE" ||
        this.order.status === "OPEN" ||
        this.order.status === "IN_PROGRESS" ||
        this.order.status === "WAITING_PARTS")
    );
  }

  get localTotal(): number {
    if (!this.order.items) return 0;
    const sum = this.order.items.reduce(
      (acc, item) => acc + (item.totalPrice || item.unitPrice * item.quantity),
      0,
    );
    return sum - (this.order.discountAmount || 0);
  }

  getStatusLabel(status?: string): string {
    return SERVICE_ORDER_STATUS_LABELS[status as ServiceOrderStatus] ?? status ?? "";
  }

  getStatusSeverity(status?: string): Severity {
    return SERVICE_ORDER_STATUS_SEVERITIES[status as ServiceOrderStatus] ?? "info";
  }

  getDecisionLabel(decision: ServiceOrderDecisionType): string {
    return DECISION_LABELS[decision];
  }

  getDecisionSeverity(decision: ServiceOrderDecisionType): Severity {
    return decision === "APPROVED" ? "success" : "danger";
  }

  getItemTypeLabel(type: string): string {
    return type === "SERVICE" ? "Serviço" : "Peça";
  }

  getItemTypeSeverity(type: string): Severity {
    return type === "SERVICE" ? "info" : "success";
  }
}
