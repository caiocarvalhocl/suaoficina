import { HttpErrorResponse } from "@angular/common/http";
import { escapeHtml } from "@shared/utils/escape-html.util";
import { Component, OnInit, inject, signal } from "@angular/core";
import { CommonModule } from "@angular/common";
import { RouterLink } from "@angular/router";
import { FormsModule } from "@angular/forms";
import { TableModule } from "primeng/table";
import { ButtonModule } from "primeng/button";
import { InputTextModule } from "primeng/inputtext";
import { DropdownModule } from "primeng/dropdown";
import { TagModule } from "primeng/tag";
import { ConfirmDialogModule } from "primeng/confirmdialog";
import { ToastModule } from "primeng/toast";
import { TooltipModule } from "primeng/tooltip";
import { ConfirmationService, MessageService } from "primeng/api";
import {
  CategoryService,
  Category,
  Page,
} from "../../../core/services/category.service";
import {
  FilterState,
  TableFilterComponent,
} from "@shared/components/table-filter/table-filter.component";
import { PermissionService } from "@core/auth/permission.service";
import { TableActionsComponent } from "@shared/components/table-actions/table-actions.component";
import { TableLazyLoadEvent } from "primeng/table";

@Component({
  selector: "app-category-list",
  standalone: true,
  imports: [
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
    TableFilterComponent,
    TableActionsComponent,
  ],
  providers: [ConfirmationService, MessageService],
  templateUrl: "./category-list.component.html",
})
export class CategoryListComponent implements OnInit {
  readonly permissions = inject(PermissionService);

  categories = signal<Category[]>([]);
  loading = signal(false);
  totalRecords = signal(0);
  first = signal(0);
  rows = signal(20);

  constructor(
    private categoryService: CategoryService,
    private confirmationService: ConfirmationService,
    private messageService: MessageService,
  ) {}

  ngOnInit(): void {
    this.loadCategories({ first: 0, rows: 20 });
  }

  currentFilter: FilterState = { search: "", active: null };

  onFilter(filter: FilterState): void {
    this.currentFilter = filter;
    this.loadCategories({ first: 0, rows: 20 });
  }

  loadCategories(event: TableLazyLoadEvent): void {
    this.loading.set(true);
    const rows = event.rows ?? 20;
    const page = (event.first ?? 0) / rows;
    this.first.set(page * rows);
    this.rows.set(rows);

    this.categoryService
      .findAll(
        page,
        rows,
        this.currentFilter.search,
        this.currentFilter.active,
      )
      .subscribe({
        next: (response: Page<Category>) => {
          this.categories.set(response.content);
          this.totalRecords.set(response.totalElements);
          this.loading.set(false);
          if (response.content.length === 0 && page > 0) {
            this.loadCategories({ first: Math.max(response.totalPages - 1, 0) * rows, rows });
          }
        },
        error: () => {
          this.loading.set(false);
          this.messageService.add({
            severity: "error",
            summary: "Erro",
            detail: "Não foi possível carregar as categorias",
          });
        },
      });
  }

  onStatusChange(): void {
    this.loadCategories({ first: 0, rows: 20 });
  }

  confirmDelete(category: Category): void {
    if (!this.permissions.can().editCatalog || category.id === undefined) return;
    this.confirmationService.confirm({
      header: "Excluir categoria?",
      message: `Esta ação é permanente e não pode ser desfeita. ${escapeHtml(category.name)} será removido. Se houver histórico, prefira desativar.`,
      icon: "pi pi-exclamation-triangle",
      rejectLabel: "Cancelar",
      acceptLabel: "Excluir",
      defaultFocus: "reject",
      rejectButtonStyleClass: "p-button-text p-button-secondary",
      acceptButtonStyleClass: "p-button-danger",
      accept: () => this.deleteCategory(category.id!),
    });
  }

  private deleteCategory(id: number): void {
    this.categoryService.delete(id).subscribe({
      next: () => {
        this.messageService.add({
          severity: "success",
          summary: "Sucesso",
          detail: "Categoria excluída com sucesso.",
        });
        this.loadCategories({ first: this.first(), rows: this.rows() });
      },
      error: (error: HttpErrorResponse) => {
        const conflict = error.status === 409;
        const knownError = conflict || error.status === 400 || error.status === 404;
        this.messageService.add({
          severity: conflict ? "warn" : "error",
          summary: conflict ? "Atenção" : "Erro",
          detail: (knownError && error.error?.message) || "Não foi possível excluir a categoria",
        });
      },
    });
  }

  confirmToggleStatus(category: Category): void {
    const action = category.active ? "desativar" : "ativar";
    this.confirmationService.confirm({
      message: `Deseja realmente ${action} a categoria "${escapeHtml(category.name)}"?`,
      header: "Confirmar",
      icon: "pi pi-exclamation-triangle",
      acceptLabel: `Sim, ${action}`,
      rejectLabel: "Cancelar",
      rejectButtonStyleClass: "p-button-text p-button-secondary",
      acceptButtonStyleClass: "p-button-primary mx-2",
      accept: () => this.toggleStatus(category),
    });
  }

  toggleStatus(category: Category): void {
    this.categoryService.toggleStatus(category.id!).subscribe({
      next: () => {
        const action = category.active ? "desativada" : "ativada";
        this.messageService.add({
          severity: "success",
          summary: "Sucesso",
          detail: `Categoria ${action} com sucesso`,
        });
        this.loadCategories({ first: 0, rows: 20 });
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
}
