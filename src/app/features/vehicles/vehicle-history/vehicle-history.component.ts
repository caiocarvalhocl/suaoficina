import { CommonModule, CurrencyPipe, DatePipe, DecimalPipe } from "@angular/common";
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { MessageService } from "primeng/api";
import { ButtonModule } from "primeng/button";
import { TableLazyLoadEvent, TableModule } from "primeng/table";
import { ToastModule } from "primeng/toast";
import { TooltipModule } from "primeng/tooltip";
import {
  ServiceOrder,
  ServiceOrderItem,
  ServiceOrderService,
} from "@core/services/service-order.service";
import { Vehicle, VehicleService } from "@core/services/vehicle.service";
import { ServiceOrderStatusTagComponent } from "@shared/components/service-order-status-tag/service-order-status-tag.component";

const VISIBLE_ITEMS = 3;

@Component({
  selector: "app-vehicle-history",
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ButtonModule,
    TableModule,
    ToastModule,
    TooltipModule,
    CurrencyPipe,
    DatePipe,
    DecimalPipe,
    ServiceOrderStatusTagComponent,
  ],
  providers: [MessageService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./vehicle-history.component.html",
  styleUrls: ["./vehicle-history.component.scss"],
})
export class VehicleHistoryComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly vehicleService = inject(VehicleService);
  private readonly serviceOrderService = inject(ServiceOrderService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly pageSize = 10;

  readonly vehicle = signal<Vehicle | null>(null);
  readonly orders = signal<ServiceOrder[]>([]);
  readonly totalRecords = signal(0);
  readonly first = signal(0);
  readonly loading = signal(true);
  readonly failed = signal(false);

  private vehicleId = 0;

  ngOnInit(): void {
    const vehicleId = Number(this.route.snapshot.paramMap.get("id"));
    if (!Number.isInteger(vehicleId) || vehicleId <= 0) {
      void this.router.navigate(["/vehicles"]);
      return;
    }
    this.vehicleId = vehicleId;
    this.loadVehicle();
    this.loadOrders(0);
  }

  onPage(event: TableLazyLoadEvent): void {
    const rows = event.rows ?? this.pageSize;
    this.loadOrders((event.first ?? 0) / rows);
  }

  retry(): void {
    this.loadOrders(this.first() / this.pageSize);
  }

  visibleItems(order: ServiceOrder): ServiceOrderItem[] {
    return (order.items ?? []).slice(0, VISIBLE_ITEMS);
  }

  hiddenItemsCount(order: ServiceOrder): number {
    return Math.max((order.items ?? []).length - VISIBLE_ITEMS, 0);
  }

  allItemsDescription(order: ServiceOrder): string {
    return (order.items ?? [])
      .map((item) => `${item.quantity}x ${item.description}`)
      .join("\n");
  }

  private loadVehicle(): void {
    this.vehicleService
      .findById(this.vehicleId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (vehicle) => this.vehicle.set(vehicle),
        error: () => {
          this.messageService.add({
            severity: "error",
            summary: "Erro",
            detail: "Veículo não encontrado",
          });
          void this.router.navigate(["/vehicles"]);
        },
      });
  }

  private loadOrders(page: number): void {
    this.loading.set(true);
    this.failed.set(false);
    this.serviceOrderService
      .findByVehicle(this.vehicleId, page, this.pageSize)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.orders.set(response.content);
          this.totalRecords.set(response.totalElements);
          this.first.set(page * this.pageSize);
          this.loading.set(false);
        },
        error: () => {
          this.orders.set([]);
          this.totalRecords.set(0);
          this.failed.set(true);
          this.loading.set(false);
        },
      });
  }
}
