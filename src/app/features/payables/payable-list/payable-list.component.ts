import { CommonModule } from "@angular/common";
import { Component, DestroyRef, OnInit, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { Payable, PayableService, PayableStatus, PayableSummary } from "@core/services/payable.service";
import { Supplier, SupplierService } from "@core/services/supplier.service";
import { describeApiError } from "@shared/utils/api-error.util";
import { ButtonModule } from "primeng/button";
import { InputTextModule } from "primeng/inputtext";
import { SkeletonModule } from "primeng/skeleton";
import { TableLazyLoadEvent, TableModule } from "primeng/table";
import { TagModule } from "primeng/tag";
import { Subscription } from "rxjs";

@Component({
  selector: "app-payable-list",
  standalone: true,
  imports: [CommonModule, RouterLink, ReactiveFormsModule, ButtonModule, InputTextModule, SkeletonModule, TableModule, TagModule],
  templateUrl: "./payable-list.component.html",
})
export class PayableListComponent implements OnInit {
  private readonly service = inject(PayableService);
  private readonly suppliersService = inject(SupplierService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;
  readonly suppliers = signal<Supplier[] | null>(null);
  readonly summary = signal<PayableSummary | null>(null);
  readonly summaryError = signal("");
  readonly items = signal<Payable[]>([]);
  readonly loading = signal(false);
  readonly error = signal("");
  readonly first = signal(0);
  readonly rows = signal(20);
  readonly totalRecords = signal(0);
  readonly labels = { OPEN: "Em aberto", PAID: "Paga", CANCELLED: "Cancelada" };
  readonly form = new FormGroup({
    search: new FormControl("", { nonNullable: true }),
    status: new FormControl<PayableStatus | "">("", { nonNullable: true }),
    overdue: new FormControl(false, { nonNullable: true }),
    supplierId: new FormControl<number | null>(null),
    dueFrom: new FormControl("", { nonNullable: true }),
    dueTo: new FormControl("", { nonNullable: true }),
  });
  private filters = this.form.getRawValue();
  private sort = "dueDate,asc";

  supplierName(id: number | null): string {
    if (id === null) return "—";
    return this.suppliers()?.find(supplier => supplier.id === id)?.name ?? `#${id}`;
  }

  ngOnInit(): void {
    this.suppliersService.findAllActive().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: suppliers => this.suppliers.set(suppliers),
      error: () => this.suppliers.set(null),
    });
    this.loadSummary();
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      this.form.controls.overdue.setValue(params.get("overdue") === "true");
      this.apply();
    });
  }

  loadSummary(): void {
    this.summaryError.set("");
    this.service.summary().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: summary => this.summary.set(summary),
      error: error => this.summaryError.set(describeApiError(error, "Não foi possível carregar o resumo.")),
    });
  }

  apply(): void {
    this.filters = this.form.getRawValue();
    this.load({ first: 0, rows: this.rows() });
  }

  load(event: TableLazyLoadEvent): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set("");
    this.first.set(event.first ?? 0);
    this.rows.set(event.rows ?? 20);
    if (typeof event.sortField === "string") {
      this.sort = event.sortField + (event.sortOrder === -1 ? ",desc" : ",asc");
    }
    this.request = this.service.findAll(this.first() / this.rows(), this.rows(), this.filters, this.sort)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: page => {
          this.items.set(page.content);
          this.totalRecords.set(page.totalElements);
          this.loading.set(false);
        },
        error: error => {
          this.items.set([]);
          this.totalRecords.set(0);
          this.error.set(describeApiError(error, "Não foi possível carregar as contas."));
          this.loading.set(false);
        },
      });
  }
}
