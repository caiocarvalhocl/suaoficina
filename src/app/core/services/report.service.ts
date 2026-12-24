import { Injectable, inject } from "@angular/core";
import { HttpClient, HttpParams } from "@angular/common/http";
import { Observable } from "rxjs";
import { environment } from "@env/environment";
import { RevenuePeriod } from "@shared/utils/revenue-period.util";
import { Page } from "@shared/types/Page";
import { PaymentMethod } from "./payment.service";

export interface PaymentMethodTotal {
  method: PaymentMethod;
  count: number;
  total: number;
}

export interface ReceiptsReport extends RevenuePeriod {
  salesTotal?: number;
  totalReceived: number;
  paymentCount: number;
  byMethod: PaymentMethodTotal[];
  reversedTotal: number;
}

export interface DelinquencyRow {
  orderId: number;
  clientId: number;
  clientName: string;
  clientPhone: string | null;
  vehiclePlate: string;
  totalAmount: number;
  paidAmount: number;
  balance: number;
  completedAt: string;
  daysSinceCompletion: number;
}

export interface DelinquencyReport extends Page<DelinquencyRow> {
  totalBalance: number;
  clientCount: number;
}

export interface DailyCashReport {
  salesTotal?: number;
  date: string;
  totalReceived: number;
  byMethod: PaymentMethodTotal[];
  reversedTotal: number;
  netReceived: number;
  payablesPaidTotal?: number | null;
  payablesByMethod?: PaymentMethodTotal[] | null;
  balance?: number | null;
}

export interface RevenueReport {
  salesCount?: number;
  salesRevenue?: number;
  combinedRevenue?: number;
  startDate: string;
  endDate: string;
  orderCount: number;
  totalRevenue: number;
  averageTicket: number;
  servicesAmount: number;
  partsAmount: number;
  discountAmount: number;
  costAmount: number;
  marginAmount: number;
  itemsWithUnknownCost: number;
  ordersWithUnknownCost: number;
}

export interface MechanicTotals {
  completedOrders: number;
  laborRevenue: number | null;
  partsRevenue: number | null;
  totalRevenue: number | null;
  averageCompletionHours: number | null;
}

export interface MechanicReportRow extends MechanicTotals {
  mechanicId: number | null;
  mechanicName: string;
  commissionPercent?: number | null;
  commissionAmount?: number | null;
}

export interface MechanicReport {
  from: string;
  to: string;
  mechanics: MechanicReportRow[];
  totals: MechanicTotals;
}

@Injectable({ providedIn: "root" })
export class ReportService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/reports`;

  receipts(period: RevenuePeriod) {
    return this.http.get<ReceiptsReport>(`${this.apiUrl}/receipts`, { params: { ...period } });
  }

  delinquency(page: number, size: number, search: string, minDaysOverdue: number) {
    return this.http.get<DelinquencyReport>(`${this.apiUrl}/delinquency`, {
      params: { page, size, search, minDaysOverdue },
    });
  }

  dailyCash(date: string) {
    return this.http.get<DailyCashReport>(`${this.apiUrl}/daily-cash`, { params: { date } });
  }

  mechanics(period: RevenuePeriod): Observable<MechanicReport> {
    const params = new HttpParams().set("from", period.startDate).set("to", period.endDate);
    return this.http.get<MechanicReport>(`${this.apiUrl}/mechanics`, { params });
  }

  revenue(period: RevenuePeriod): Observable<RevenueReport> {
    const params = new HttpParams()
      .set("startDate", period.startDate)
      .set("endDate", period.endDate);
    return this.http.get<RevenueReport>(`${this.apiUrl}/revenue`, { params });
  }
}
