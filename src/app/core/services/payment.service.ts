import { Injectable, inject } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Page } from "@shared/types/Page";
import { Observable } from "rxjs";
import { environment } from "@env/environment";

export type PaymentMethod = "CASH" | "PIX" | "CARD" | "CREDIT_CARD" | "DEBIT_CARD";
export type NewPaymentMethod = Exclude<PaymentMethod, "CARD">;
export type PaymentStatus = "UNPAID" | "PARTIAL" | "PAID";

export interface Payment {
  id: number;
  serviceOrderId: number;
  amount: number;
  method: PaymentMethod;
  paidAt: string;
  userId: number;
  userName: string;
  createdAt: string;
  reversed: boolean;
  reversalRequestPending: boolean;
  notes?: string | null;
  reversedAt: string | null;
  reversedByUserId: number | null;
  reversedByUserName: string | null;
  reversalReason: string | null;
}

export interface PaymentReversalRequest {
  id: number;
  orderId: number;
  paymentId: number;
  amount: number;
  method: PaymentMethod;
  reason: string;
  status: "PENDING" | "APPROVED" | "DENIED";
  requestedBy: { id: number; name: string };
  requestedAt: string;
  decidedBy: { id: number; name: string } | null;
  decidedAt: string | null;
  denialReason: string | null;
}

export interface PaymentRequest {
  amount: number;
  method: NewPaymentMethod;
  paidAt?: string;
}

@Injectable({ providedIn: "root" })
export class PaymentService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/service-orders`;

  findByOrder(orderId: number): Observable<Payment[]> {
    return this.http.get<Payment[]>(this.paymentsUrl(orderId));
  }

  register(orderId: number, request: PaymentRequest, idempotencyKey?: string): Observable<Payment> {
    return this.http.post<Payment>(this.paymentsUrl(orderId), request, {
      headers: idempotencyKey === undefined ? {} : { "Idempotency-Key": idempotencyKey },
    });
  }

  reverse(orderId: number, paymentId: number, reason: string): Observable<Payment> {
    return this.http.post<Payment>(
      `${this.paymentsUrl(orderId)}/${paymentId}/reversal`,
      { reason },
    );
  }

  requestReversal(orderId: number, paymentId: number, reason: string): Observable<PaymentReversalRequest> {
    return this.http.post<PaymentReversalRequest>(`${this.paymentsUrl(orderId)}/${paymentId}/reversal-requests`, { reason });
  }

  listByOrder(orderId: number): Observable<PaymentReversalRequest[]> {
    return this.http.get<PaymentReversalRequest[]>(`${this.paymentsUrl(orderId)}/reversal-requests`);
  }

  listPending(page = 0, size = 5): Observable<Page<PaymentReversalRequest>> {
    return this.http.get<Page<PaymentReversalRequest>>(`${environment.apiUrl}/payment-reversal-requests`, {
      params: { status: "PENDING", page, size, sort: "requestedAt,asc" },
    });
  }

  approve(id: number): Observable<PaymentReversalRequest> {
    return this.http.post<PaymentReversalRequest>(`${environment.apiUrl}/payment-reversal-requests/${id}/approve`, {});
  }

  deny(id: number, reason: string): Observable<PaymentReversalRequest> {
    return this.http.post<PaymentReversalRequest>(`${environment.apiUrl}/payment-reversal-requests/${id}/deny`, { reason });
  }

  private paymentsUrl(orderId: number): string {
    return `${this.apiUrl}/${orderId}/payments`;
  }
}
