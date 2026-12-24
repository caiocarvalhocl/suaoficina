import { Supplier, SupplierService } from "@core/services/supplier.service";
import { Component, OnInit, inject, signal, ViewChild } from "@angular/core";
import { CommonModule, CurrencyPipe, DatePipe } from "@angular/common";
import { FormsModule, NgForm } from "@angular/forms";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { InputTextModule } from "primeng/inputtext";
import { InputNumberModule } from "primeng/inputnumber";
import { InputTextareaModule } from "primeng/inputtextarea";
import { DropdownModule } from "primeng/dropdown";
import { ButtonModule } from "primeng/button";
import { TableModule } from "primeng/table";
import { TagModule } from "primeng/tag";
import { CardModule } from "primeng/card";
import { ToastModule } from "primeng/toast";
import { MessageService } from "primeng/api";
import {
  ProductService,
  Product,
  StockMovement,
  Page,
  STOCK_MOVEMENT_SORTABLE_FIELDS,
} from "../../../core/services/product.service";
import { PermissionService } from "@core/auth/permission.service";
import { Severity } from "@shared/types/Severity";
import { FormFieldComponent } from "@shared/components/form-field/form-field.component";
import { TableLazyLoadEvent } from "primeng/table";
import { HttpErrorResponse } from "@angular/common/http";
import { SortState, sortFromTableEvent } from "@shared/utils/list-sort.util";
import {
  applyFieldErrors,
  describeApiError,
} from "@shared/utils/api-error.util";

const DEFAULT_HISTORY_SORT: SortState = { field: "createdAt", direction: "desc" };

@Component({
  selector: "app-stock-movement",
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    InputNumberModule,
    InputTextModule,
    InputTextareaModule,
    DropdownModule,
    ButtonModule,
    TableModule,
    TagModule,
    CardModule,
    ToastModule,
    CurrencyPipe,
    DatePipe,
    FormFieldComponent,
  ],
  providers: [MessageService],
  templateUrl: "./stock-movement.component.html",
  styleUrls: ["./stock-movement.component.scss"],
})
export class StockMovementComponent implements OnInit {
  @ViewChild(NgForm) private form?: NgForm;

  readonly permissions = inject(PermissionService);

  product: Product | null = null;
  movements = signal<StockMovement[]>([]);
  loading = signal(true);
  saving = signal(false);
  totalRecords = signal(0);

  private historySort = DEFAULT_HISTORY_SORT;

  private readonly supplierService = inject(SupplierService);
  suppliers = signal<Supplier[]>([]);
  supplierId: number | undefined;
  unitCost: number | undefined;
  invoiceNumber = "";
  private movementTypeValue: "IN" | "OUT" | "ADJUSTMENT" = "IN";

  get movementType(): "IN" | "OUT" | "ADJUSTMENT" {
    return this.movementTypeValue;
  }

  set movementType(value: "IN" | "OUT" | "ADJUSTMENT") {
    if (value !== this.movementTypeValue) this.clearPurchase();
    this.movementTypeValue = value;
  }

  private clearPurchase(): void {
    this.supplierId = undefined;
    this.unitCost = undefined;
    this.invoiceNumber = "";
  }
  quantity: number = 1;
  reason: string = "";

  typeOptions = [
    { label: "Entrada", value: "IN" },
    { label: "Saída", value: "OUT" },
    { label: "Ajuste", value: "ADJUSTMENT" },
  ];

  constructor(
    private productService: ProductService,
    private messageService: MessageService,
    private route: ActivatedRoute,
    private router: Router,
  ) {}

  ngOnInit(): void {
    if (this.permissions.can().manageSuppliers) {
      this.supplierService.findAllActive().subscribe({
        next: suppliers => this.suppliers.set(suppliers),
        error: () => this.suppliers.set([]),
      });
    }
    const id = this.route.snapshot.paramMap.get("id");
    if (id) {
      this.loadProduct(+id);
      this.loadMovements(+id, { first: 0, rows: 10 });
    } else {
      this.router.navigate(["/products"]);
    }
  }

  loadProduct(id: number): void {
    this.productService.findById(id).subscribe({
      next: (product: Product) => {
        this.product = product;
        this.loading.set(false);
      },
      error: () => {
        this.messageService.add({
          severity: "error",
          summary: "Erro",
          detail: "Produto não encontrado",
        });
        this.router.navigate(["/products"]);
      },
    });
  }

  loadMovements(productId: number, event: TableLazyLoadEvent): void {
    const rows = event.rows ?? 10;
    const page = (event.first ?? 0) / rows;
    this.historySort =
      sortFromTableEvent(event, STOCK_MOVEMENT_SORTABLE_FIELDS) ?? this.historySort;
    this.productService.getStockHistory(productId, page, rows, this.historySort).subscribe({
      next: (response: Page<StockMovement>) => {
        this.movements.set(response.content);
        this.totalRecords.set(response.totalElements);
      },
    });
  }

  onSubmit(): void {
    if (this.quantity <= 0 && this.movementType !== "ADJUSTMENT") {
      this.messageService.add({
        severity: "warn",
        summary: "Atenção",
        detail: "Quantidade deve ser maior que zero",
      });
      return;
    }

    this.saving.set(true);
    this.productService
      .addStockMovement(this.product!.id!, {
        type: this.movementType,
        quantity: this.quantity,
        reason: this.reason,
        ...(this.movementType === "IN" ? {
          ...(this.supplierId != null ? { supplierId: this.supplierId } : {}),
          ...(this.unitCost != null ? { unitCost: this.unitCost } : {}),
          ...(this.invoiceNumber.trim() ? { invoiceNumber: this.invoiceNumber.trim() } : {}),
        } : {}),
      })
      .subscribe({
        next: movement => {
          if (this.permissions.can().viewProductCost && movement.type === "IN" && movement.costPriceAfter != null) {
            const cost = movement.costPriceAfter.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
            this.messageService.add({ severity: "info", summary: "Custo médio", detail: `Custo médio do produto atualizado para ${cost}` });
          }
          this.messageService.add({
            severity: "success",
            summary: "Sucesso",
            detail: "Movimentação registrada",
          });
          this.loadProduct(this.product!.id!);
          this.loadMovements(this.product!.id!, { first: 0, rows: 10 });
          this.quantity = 1;
          this.reason = "";
          this.clearPurchase();
          this.saving.set(false);
        },
        error: (err: HttpErrorResponse) => {
          const unmatched = applyFieldErrors(this.form, err);
          this.saving.set(false);
          this.messageService.add({
            severity: "error",
            summary: "Erro",
            detail: describeApiError(
              err,
              "Não foi possível registrar a movimentação",
              unmatched,
            ),
          });
        },
      });
  }

  getTypeSeverity(type: string): Severity {
    switch (type) {
      case "IN":
        return "success";
      case "OUT":
        return "danger";
      default:
        return "info";
    }
  }

  getTypeLabel(type: string): string {
    switch (type) {
      case "IN":
        return "Entrada";
      case "OUT":
        return "Saída";
      default:
        return "Ajuste";
    }
  }
}
