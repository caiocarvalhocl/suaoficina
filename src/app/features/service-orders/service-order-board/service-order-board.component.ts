import { CommonModule, DOCUMENT } from "@angular/common";
import { Component, DestroyRef, EventEmitter, Input, OnChanges, Output, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { CdkDrag, CdkDragDrop, CdkDragEnd, CdkDropList, DragDropModule } from "@angular/cdk/drag-drop";
import { RouterLink } from "@angular/router";
import { MessageService } from "primeng/api";
import { ButtonModule } from "primeng/button";
import { TagModule } from "primeng/tag";
import { Subscription, finalize } from "rxjs";
import { ServiceOrder, ServiceOrderService, ServiceOrderStatus } from "@core/services/service-order.service";
import { ServiceOrderTransitionService } from "@core/services/service-order-transition.service";
import { SERVICE_ORDER_STATUS_LABELS } from "@shared/utils/service-order-status.util";
import { SortState } from "@shared/utils/list-sort.util";
import { toIsoDate } from "@shared/utils/revenue-period.util";
import { ACTIVE_SERVICE_ORDER_STATUSES, ServiceOrderListFilters } from "../service-order-list/service-order-list.filters";

const DEFAULT_COLUMNS: readonly ServiceOrderStatus[] = ["QUOTE", "OPEN", "IN_PROGRESS", "WAITING_PARTS", "COMPLETED"];
const PAGE_SIZE = 20;

interface BoardColumn {
  status: ServiceOrderStatus;
  orders: ServiceOrder[];
  total: number;
  nextPage: number;
  loading: boolean;
  failed: boolean;
}

@Component({
  selector: "app-service-order-board",
  standalone: true,
  imports: [CommonModule, RouterLink, DragDropModule, ButtonModule, TagModule],
  templateUrl: "./service-order-board.component.html",
  styleUrl: "./service-order-board.component.scss",
})
export class ServiceOrderBoardComponent implements OnChanges {
  @Input({ required: true }) filters!: ServiceOrderListFilters;
  @Input({ required: true }) sort!: SortState;
  @Input() activeOnly = false;
  @Output() readonly viewAllCompleted = new EventEmitter<void>();

  private readonly service = inject(ServiceOrderService);
  private readonly transitions = inject(ServiceOrderTransitionService);
  private readonly messages = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private requests = new Subscription();

  readonly columns = signal<BoardColumn[]>([]);
  readonly moving = signal(false);
  readonly labels = SERVICE_ORDER_STATUS_LABELS;

  ngOnChanges(): void {
    this.reload();
  }

  private reload(): void {
    this.requests.unsubscribe();
    this.requests = new Subscription();
    const available = this.activeOnly ? ACTIVE_SERVICE_ORDER_STATUSES : DEFAULT_COLUMNS;
    const status = this.filters.status;
    const statuses = status && (!this.activeOnly || available.includes(status)) ? [status] : available;
    this.columns.set(statuses.map((status) => ({
      status, orders: [], total: 0, nextPage: 0, loading: false, failed: false,
    })));
    this.columns().forEach((column) => this.loadMore(column));
  }

  usesRecentCompletions(status: ServiceOrderStatus): boolean {
    return status === "COMPLETED" && !this.filters.completedFrom && !this.filters.completedTo;
  }

  loadMore(column: BoardColumn): void {
    if (column.loading) return;
    this.update(column.status, { loading: true, failed: false });
    const today = new Date();
    const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29);
    const period = this.usesRecentCompletions(column.status)
      ? { completedFrom: toIsoDate(from), completedTo: toIsoDate(today) }
      : {};
    this.requests.add(this.service.findAll({
      ...this.filters, ...period, status: column.status,
      page: column.nextPage, size: PAGE_SIZE, sort: this.sort,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (page) => this.update(column.status, {
        orders: [...column.orders, ...page.content],
        total: page.totalElements,
        nextPage: column.nextPage + 1,
        loading: false,
      }),
      error: () => {
        this.update(column.status, { loading: false, failed: true });
        this.showError("Não foi possível carregar as ordens de serviço");
      },
    }));
  }

  private update(status: ServiceOrderStatus, patch: Partial<BoardColumn>): void {
    this.columns.update((columns) => columns.map((column) =>
      column.status === status ? { ...column, ...patch } : column));
  }

  totalAmount(column: BoardColumn): number {
    return column.orders.reduce((total, order) => total + (order.totalAmount ?? 0), 0);
  }

  targets(order: ServiceOrder): ServiceOrderStatus[] {
    return this.columns().map((column) => column.status).filter((status) => this.transitions.canMove(order, status));
  }

  readonly canEnter = (drag: CdkDrag<ServiceOrder>, list: CdkDropList<ServiceOrderStatus>): boolean =>
    !this.moving() && (drag.data.status === list.data || this.transitions.canMove(drag.data, list.data));

  drop(event: CdkDragDrop<ServiceOrderStatus, ServiceOrderStatus, ServiceOrder>): void {
    if (event.isPointerOverContainer && event.previousContainer !== event.container) {
      this.move(event.item.data, event.container.data);
    }
  }

  dragEnded(event: CdkDragEnd<ServiceOrder>): void {
    const { x, y } = event.dropPoint;
    const element = this.document.elementFromPoint(x, y);
    const target = this.columns().find((column) =>
      element?.closest("[data-board-status]")?.getAttribute("data-board-status") === column.status);
    if (target && target.status !== event.source.data.status && !this.transitions.canMove(event.source.data, target.status)) {
      this.showError(this.transitions.errorMessage(event.source.data, target.status));
    }
  }

  keyboardMove(order: ServiceOrder, select: HTMLSelectElement): void {
    const target = this.targets(order).find((status) => status === select.value);
    select.value = "";
    if (target) this.move(order, target);
  }

  move(order: ServiceOrder, target: ServiceOrderStatus): void {
    if (this.moving() || order.status === target) return;
    this.moving.set(true);
    this.transitions.move(order, target).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.moving.set(false)),
    ).subscribe({
      next: () => {
        this.messages.add({ severity: "success", summary: "Sucesso", detail: "Status atualizado" });
        this.reload();
      },
      error: (err) => this.showError(err.error?.message || "Não foi possível alterar o status"),
    });
  }

  private showError(detail: string): void {
    this.messages.add({ severity: "error", summary: "Erro", detail });
  }
}
