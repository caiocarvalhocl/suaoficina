import { Injectable, inject } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Observable } from "rxjs";
import { environment } from "@env/environment";
import { ServiceOrderStatus } from "./service-order.service";

export interface AgendaOrder {
  id: number;
  status: ServiceOrderStatus;
  expectedDeliveryAt: string;
  clientName: string;
  vehiclePlate: string;
  vehicleModel: string;
  responsibleId: number | null;
  responsibleName: string | null;
  reportedProblem: string | null;
  totalAmount?: number | null;
}

export interface AgendaDay {
  date: string;
  orders: AgendaOrder[];
}

export interface AgendaResponse {
  from: string;
  to: string;
  days: AgendaDay[];
  overdue: AgendaOrder[];
  overdueTotal: number;
  unscheduledCount: number;
}

@Injectable({ providedIn: "root" })
export class AgendaService {
  private readonly http = inject(HttpClient);

  find(from: string, to: string): Observable<AgendaResponse> {
    return this.http.get<AgendaResponse>(`${environment.apiUrl}/agenda`, { params: { from, to } });
  }
}
