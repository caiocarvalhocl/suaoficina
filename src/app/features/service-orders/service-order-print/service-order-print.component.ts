import { CurrencyPipe, DatePipe, DecimalPipe } from "@angular/common";
import { Component, input } from "@angular/core";
import { WorkshopHeaderComponent } from "@shared/components/workshop-header/workshop-header.component";
import { WORKSHOP, WorkshopIdentity } from "@core/config/workshop";
import {
  ServiceOrder,
  ServiceOrderItem,
} from "@core/services/service-order.service";
import { FUEL_LEVEL_LABELS } from "@shared/utils/service-order-checklist.util";
import { SERVICE_ORDER_STATUS_LABELS } from "@shared/utils/service-order-status.util";

@Component({
  selector: "app-service-order-print",
  standalone: true,
  imports: [CurrencyPipe, DatePipe, DecimalPipe, WorkshopHeaderComponent],
  templateUrl: "./service-order-print.component.html",
  styleUrls: ["./service-order-print.component.scss"],
})
export class ServiceOrderPrintComponent {
  readonly fuelLevels = FUEL_LEVEL_LABELS;
  readonly order = input.required<ServiceOrder>();
  readonly workshop = input<WorkshopIdentity>(WORKSHOP);

  protected get items(): ServiceOrderItem[] {
    return this.order().items ?? [];
  }

  protected get cancelled(): boolean {
    return this.order().status === "CANCELLED";
  }

  protected get statusLabel(): string {
    const status = this.order().status;
    return status ? SERVICE_ORDER_STATUS_LABELS[status] : "";
  }

  protected get subtotal(): number {
    const { servicesAmount, partsAmount } = this.order();
    return (servicesAmount ?? 0) + (partsAmount ?? 0);
  }

  protected itemTotal(item: ServiceOrderItem): number {
    return item.totalPrice ?? item.quantity * item.unitPrice;
  }

  protected itemTypeLabel(item: ServiceOrderItem): string {
    return item.type === "SERVICE" ? "Serviço" : "Peça";
  }
}
