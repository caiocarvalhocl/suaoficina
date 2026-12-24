import { Injectable, inject } from "@angular/core";
import { HttpClient, HttpParams } from "@angular/common/http";
import { environment } from "@env/environment";
import { Page } from "@shared/types/Page";
import { NewPaymentMethod } from "./payment.service";

export type PayableStatus = "OPEN" | "PAID" | "CANCELLED";

export interface PayableRequest {
  description: string;
  supplierId: number | null;
  amount: number;
  dueDate: string;
  invoiceNumber: string;
  notes: string;
}

export interface Payable extends Omit<PayableRequest, "invoiceNumber" | "notes"> {
  id: number;
  invoiceNumber: string | null;
  notes: string | null;
  status: PayableStatus;
  overdue: boolean;
  paidAt: string | null;
  paidAmount: number | null;
  paymentMethod: NewPaymentMethod | null;
  cancellationReason: string | null;
  userId: number;
  createdAt: string;
  updatedAt: string;
}

export interface PayableSummary {
  openCount: number;
  openTotal: number;
  overdueCount: number;
  overdueTotal: number;
  dueTodayTotal: number;
  dueNext7DaysTotal: number;
  paidThisMonthTotal: number;
}

export interface PayableFilters {
  status: PayableStatus | "";
  overdue: boolean;
  supplierId: number | null;
  dueFrom: string;
  dueTo: string;
  search: string;
}

export interface PayablePayment {
  paidAt: string;
  paidAmount: number;
  paymentMethod: NewPaymentMethod;
}

@Injectable({ providedIn: "root" })
export class PayableService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/payables`;

  findAll(page: number, size: number, filters: PayableFilters, sort = "dueDate,asc") {
    let params = new HttpParams().set("page", page).set("size", size).set("sort", sort);
    for (const [key, value] of Object.entries(filters)) {
      if (value !== null && value !== "" && value !== false) params = params.set(key, String(value));
    }
    return this.http.get<Page<Payable>>(this.url, { params });
  }

  findById(id: number) {
    return this.http.get<Payable>(`${this.url}/${id}`);
  }

  create(item: PayableRequest) {
    return this.http.post<Payable>(this.url, item);
  }

  update(id: number, item: PayableRequest) {
    return this.http.put<Payable>(`${this.url}/${id}`, item);
  }

  pay(id: number, payment: PayablePayment) {
    return this.http.post<Payable>(`${this.url}/${id}/pay`, payment);
  }

  cancel(id: number, reason: string) {
    return this.http.post<Payable>(`${this.url}/${id}/cancel`, { reason });
  }

  summary() {
    return this.http.get<PayableSummary>(`${this.url}/summary`);
  }
}
