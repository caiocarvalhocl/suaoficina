import { Component, DestroyRef, OnInit, WritableSignal, computed, inject, signal } from "@angular/core";
import { CommonModule } from "@angular/common";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { RouterLink } from "@angular/router";
import { AuthService } from "../../core/services/auth.service";
import { PermissionService } from "@core/auth/permission.service";
import { DashboardService, DashboardOrder, DashboardProduct, DashboardRevenue, DashboardSummary, PendingOrderStatus } from "@core/services/dashboard.service";
import { PaymentReversalRequest, PaymentService } from "@core/services/payment.service";
import { Page } from "@shared/types/Page";
import { ServiceOrderStatusTagComponent } from "@shared/components/service-order-status-tag/service-order-status-tag.component";

interface LoadState<T> {
  data: T | null;
  loading: boolean;
  error: boolean;
}

function blockState<T>(): WritableSignal<LoadState<T>> {
  return signal({ data: null, loading: true, error: false });
}

const PENDING_STAGES: readonly { status: PendingOrderStatus; label: string; linkLabel: string; icon: string }[] = [
  { status: "QUOTE", label: "Orçamentos", linkLabel: "orçamentos", icon: "pi pi-file" },
  { status: "OPEN", label: "Abertas", linkLabel: "ordens abertas", icon: "pi pi-folder-open" },
  { status: "IN_PROGRESS", label: "Em andamento", linkLabel: "ordens em andamento", icon: "pi pi-wrench" },
  { status: "WAITING_PARTS", label: "Aguardando peças", linkLabel: "ordens aguardando peças", icon: "pi pi-box" },
];

@Component({
  selector: "app-dashboard",
  standalone: true,
  imports: [CommonModule, RouterLink, ServiceOrderStatusTagComponent],
  templateUrl: "./dashboard.component.html",
  styleUrls: ["./dashboard.component.scss"],
})
export class DashboardComponent implements OnInit {
  readonly authService = inject(AuthService);
  readonly permissions = inject(PermissionService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dashboardService = inject(DashboardService);

  private readonly paymentService = inject(PaymentService);
  readonly reversals = blockState<Page<PaymentReversalRequest>>();
  readonly reversalPage = signal(0);

  loadReversals(page: number): void {
    if (!this.permissions.can().decidePaymentReversal || this.reversals().loading) return;
    const previous = this.reversals().data;
    this.reversals.set({ data: previous, loading: true, error: false });
    this.paymentService.listPending(page, 5).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => {
        this.reversalPage.set(page);
        this.reversals.set({
          data: { ...result, content: [...(previous?.content ?? []), ...result.content] },
          loading: false,
          error: false,
        });
      },
      error: () => this.reversals.set({ data: previous, loading: false, error: true }),
    });
  }

  readonly clients = blockState<number>();
  readonly vehicles = blockState<number>();
  readonly lowStockCount = blockState<number>();
  readonly pendingCounts = blockState<number[]>();
  readonly revenue = blockState<DashboardRevenue>();
  readonly payables = signal<DashboardSummary["payables"]>(null);
  readonly agenda = signal<DashboardSummary["agenda"]>(null);
  readonly recentOrders = blockState<DashboardOrder[]>();
  readonly lowStockProducts = blockState<DashboardProduct[]>();

  readonly orderStages = computed(() => PENDING_STAGES.map((stage, index) => ({
    ...stage,
    count: this.pendingCounts().data?.[index] ?? null,
  })));
  readonly countPendingOrders = computed(() =>
    this.pendingCounts().data?.reduce((sum, count) => sum + count, 0) ?? null,
  );
  readonly isMechanic = computed(() => this.permissions.role() === "MECANICO");
  readonly responsibleId = computed(() => this.isMechanic() ? this.authService.currentUser()?.id : undefined);

  ngOnInit(): void {
    this.loadSummary();
  }

  loadSummary(): void {
    if (!this.authService.currentUser()) return;
    this.payables.set(null);
    this.agenda.set(null);
    const states = [this.clients, this.vehicles, this.lowStockCount, this.pendingCounts,
      this.revenue, this.recentOrders, this.lowStockProducts, this.reversals];
    for (const state of states) {
      state.set({ data: null, loading: true, error: false });
    }
    this.reversalPage.set(0);
    this.dashboardService.summary().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: summary => {
        this.loaded(this.clients, summary.clients ?? null);
        this.loaded(this.vehicles, summary.vehicles ?? null);
        this.loaded(this.lowStockCount, summary.lowStockCount);
        this.loaded(this.pendingCounts, PENDING_STAGES.map(stage => summary.pendingCounts[stage.status]));
        this.loaded(this.revenue, summary.revenue ?? null);
        this.payables.set(this.permissions.can().managePayables ? summary.payables : null);
        this.agenda.set(summary.agenda);
        this.loaded(this.recentOrders, summary.recentOrders);
        this.loaded(this.lowStockProducts, summary.lowStockProducts);
        this.loaded(this.reversals, summary.reversals ?? null);
      },
      error: () => {
        for (const state of states) {
          state.set({ data: null, loading: false, error: true });
        }
      },
    });
  }

  private loaded<T>(state: WritableSignal<LoadState<T>>, data: T | null): void {
    state.set({ data, loading: false, error: false });
  }
}
