import { Injectable, inject } from "@angular/core";
import { Observable, throwError } from "rxjs";
import { PermissionService } from "../auth/permission.service";
import { ServiceOrder, ServiceOrderService, ServiceOrderStatus } from "./service-order.service";
import { canChangeStatus } from "@shared/utils/service-order-transitions.util";

@Injectable({ providedIn: "root" })
export class ServiceOrderTransitionService {
  private readonly permissions = inject(PermissionService);
  private readonly orders = inject(ServiceOrderService);

  canMove(order: ServiceOrder, target: ServiceOrderStatus): boolean {
    if (order.id === undefined || !this.permissions.canChangeOrder(order)) return false;
    if (target === "COMPLETED" && order.hasPendingAddendum) return false;
    if (target === "CANCELLED" || target === "REJECTED") return false;
    if (order.status === "QUOTE") return target === "OPEN" && this.permissions.can().decideQuote;
    return canChangeStatus(order.status, target);
  }

  errorMessage(order: ServiceOrder, target: ServiceOrderStatus): string {
    if (target === "COMPLETED" && order.hasPendingAddendum) {
      return "Aprove ou recuse o aditivo antes de concluir.";
    }
    return `Transição inválida: ${order.status} → ${target}`;
  }

  move(order: ServiceOrder, target: ServiceOrderStatus): Observable<ServiceOrder> {
    if (!this.canMove(order, target) || order.id === undefined) {
      return throwError(() => ({ error: { message: this.errorMessage(order, target) } }));
    }
    return order.status === "QUOTE"
      ? this.orders.approve(order.id)
      : this.orders.changeStatus(order.id, target);
  }
}
