import { Component, OnInit, inject, signal } from "@angular/core";
import { CommonModule } from "@angular/common";
import { RouterLink } from "@angular/router";
import { TableModule, TableLazyLoadEvent } from "primeng/table";
import { ButtonModule } from "primeng/button";
import { TagModule } from "primeng/tag";
import { ConfirmDialogModule } from "primeng/confirmdialog";
import { ToastModule } from "primeng/toast";
import { SkeletonModule } from "primeng/skeleton";
import { ConfirmationService, MessageService } from "primeng/api";
import { ServiceCatalogService, ServiceCatalogItem } from "@core/services/service-catalog.service";
import { FilterState, TableFilterComponent } from "@shared/components/table-filter/table-filter.component";
import { TableActionsComponent } from "@shared/components/table-actions/table-actions.component";
import { PermissionService } from "@core/auth/permission.service";
import { escapeHtml } from "@shared/utils/escape-html.util";

@Component({
  selector: "app-service-catalog-list",
  standalone: true,
  imports: [CommonModule, RouterLink, TableModule, ButtonModule, TagModule, ConfirmDialogModule, ToastModule, SkeletonModule, TableFilterComponent, TableActionsComponent],
  providers: [ConfirmationService, MessageService],
  templateUrl: "./service-catalog-list.component.html",
})
export class ServiceCatalogListComponent implements OnInit {
  readonly permissions = inject(PermissionService);
  private readonly service = inject(ServiceCatalogService);
  private readonly confirmation = inject(ConfirmationService);
  private readonly messages = inject(MessageService);
  items = signal<ServiceCatalogItem[]>([]);
  loading = signal(false);
  failed = signal(false);
  totalRecords = signal(0);
  first = signal(0);
  rows = signal(20);
  currentFilter: FilterState = { search: "", active: null };

  ngOnInit(): void {
    this.load({ first: 0, rows: 20 });
  }

  onFilter(filter: FilterState): void {
    this.currentFilter = filter;
    this.load({ first: 0, rows: this.rows() });
  }

  load(event: TableLazyLoadEvent): void {
    this.loading.set(true);
    this.failed.set(false);
    const rows = event.rows ?? 20;
    const first = event.first ?? 0;
    this.rows.set(rows);
    this.first.set(first);
    this.service.findAll(first / rows, rows, this.currentFilter.search, this.currentFilter.active).subscribe({
      next: page => {
        this.items.set(page.content);
        this.totalRecords.set(page.totalElements);
        this.loading.set(false);
      },
      error: () => {
        this.items.set([]);
        this.totalRecords.set(0);
        this.failed.set(true);
        this.loading.set(false);
      },
    });
  }

  confirmToggleStatus(item: ServiceCatalogItem): void {
    if (!this.permissions.can().manageServiceCatalog || item.id === undefined) return;
    const action = item.active ? "desativar" : "ativar";
    this.confirmation.confirm({
      header: "Confirmar",
      message: `Deseja realmente ${action} "${escapeHtml(item.name)}"?`,
      icon: "pi pi-exclamation-triangle",
      acceptLabel: `Sim, ${action}`,
      rejectLabel: "Cancelar",
      accept: () => this.toggleStatus(item),
    });
  }

  toggleStatus(item: ServiceCatalogItem): void {
    if (!this.permissions.can().manageServiceCatalog || item.id === undefined) return;
    this.service.toggleStatus(item.id).subscribe({
      next: () => {
        this.messages.add({ severity: "success", summary: "Sucesso", detail: "Status atualizado com sucesso" });
        this.load({ first: 0, rows: this.rows() });
      },
      error: () => this.messages.add({ severity: "error", summary: "Erro", detail: "Não foi possível alterar o status" }),
    });
  }
}
