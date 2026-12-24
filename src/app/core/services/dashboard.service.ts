import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Observable } from "rxjs";
import { environment } from "@env/environment";
import { Page } from "@shared/types/Page";
import { PaymentReversalRequest } from "./payment.service";
import { Product } from "./product.service";
import { RevenueReport } from "./report.service";
import { ServiceOrder, ServiceOrderCancellationRequest } from "./service-order.service";
import { VehicleRevision } from "./vehicle.service";

export type PendingOrderStatus = "QUOTE" | "OPEN" | "IN_PROGRESS" | "WAITING_PARTS";
export type DashboardOrder = Pick<ServiceOrder, "id" | "clientId" | "vehicleId" | "responsibleId" | "clientName" | "vehiclePlate" | "vehicleModel" | "responsibleName" | "status" | "totalAmount" | "createdAt">;
export type DashboardProduct = Pick<Product, "id" | "name" | "stockQuantity" | "minimumStock" | "unit"> & {
  barcode?: string | null;
  categoryName?: string | null;
};
export type DashboardRevenue = Pick<RevenueReport, "startDate" | "endDate" | "orderCount" | "totalRevenue">;

export interface DashboardSummary {
  agenda?: { deliveriesToday: number; overdueCount: number; unscheduledCount: number } | null;
  payables?: { overdueCount: number; overdueTotal: number; dueNext7DaysTotal: number } | null;
  clients?: number | null;
  vehicles?: number | null;
  pendingCounts: Record<PendingOrderStatus, number>;
  recentOrders: DashboardOrder[];
  lowStockCount: number;
  lowStockProducts: DashboardProduct[];
  reversals?: Page<PaymentReversalRequest> | null;
  cancellations?: Page<ServiceOrderCancellationRequest> | null;
  revisions: Page<VehicleRevision>;
  revenue?: DashboardRevenue | null;
}

@Injectable({ providedIn: "root" })
export class DashboardService {
  constructor(private http: HttpClient) {}

  summary(): Observable<DashboardSummary> {
    return this.http.get<DashboardSummary>(`${environment.apiUrl}/dashboard/summary`);
  }
}
