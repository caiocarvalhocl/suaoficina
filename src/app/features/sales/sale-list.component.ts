import { CommonModule } from "@angular/common";
import { Component, DestroyRef, OnInit, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";
import { RouterLink } from "@angular/router";
import { TableModule, TableLazyLoadEvent } from "primeng/table";
import { ButtonModule } from "primeng/button";
import { TagModule } from "primeng/tag";
import { InputTextModule } from "primeng/inputtext";
import { DropdownModule } from "primeng/dropdown";
import { Subscription } from "rxjs";
import { Sale, SaleQuery, SaleService, SaleStatus, SALE_STATUS_LABELS } from "@core/services/sale.service";
import { sortFromTableEvent } from "@shared/utils/list-sort.util";
import { describeApiError } from "@shared/utils/api-error.util";

@Component({
  selector: "app-sale-list",
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, TableModule, ButtonModule, TagModule, InputTextModule, DropdownModule],
  templateUrl: "./sale-list.component.html",
})
export class SaleListComponent implements OnInit {
  private readonly service = inject(SaleService);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;
  private query: SaleQuery = { page: 0, size: 20, sort: { field: "createdAt", direction: "desc" } };
  readonly items = signal<Sale[]>([]);
  readonly loading = signal(false);
  readonly error = signal("");
  readonly totalRecords = signal(0);
  readonly first = signal(0);
  readonly rows = signal(20);
  readonly labels = SALE_STATUS_LABELS;
  readonly statuses = [
    { label: "Todas", value: null },
    { label: "Concluída", value: "COMPLETED" },
    { label: "Cancelada", value: "CANCELLED" },
  ];
  readonly form = new FormGroup({
    search: new FormControl("", { nonNullable: true }),
    status: new FormControl<SaleStatus | null>(null),
    createdFrom: new FormControl("", { nonNullable: true }),
    createdTo: new FormControl("", { nonNullable: true }),
  });

  ngOnInit(): void { this.reload(); }

  apply(): void {
    const filters = this.form.getRawValue();
    if (filters.createdFrom && filters.createdTo && filters.createdFrom > filters.createdTo) {
      this.error.set("A data inicial não pode ser posterior à data final.");
      return;
    }
    this.query = { ...this.query, ...filters, page: 0 };
    this.first.set(0);
    this.reload();
  }

  load(event: TableLazyLoadEvent): void {
    const rows = event.rows ?? 20;
    const first = event.first ?? 0;
    this.rows.set(rows);
    this.first.set(first);
    this.query = {
      ...this.query,
      page: first / rows,
      size: rows,
      sort: sortFromTableEvent(event, ["id", "createdAt", "status", "totalAmount"]) ?? this.query.sort,
    };
    this.reload();
  }

  reload(): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set("");
    this.request = this.service.findAll(this.query).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: page => {
        this.items.set(page.content);
        this.totalRecords.set(page.totalElements);
        this.loading.set(false);
      },
      error: error => {
        this.items.set([]);
        this.totalRecords.set(0);
        this.error.set(describeApiError(error, "Não foi possível carregar as vendas."));
        this.loading.set(false);
      },
    });
  }
}
