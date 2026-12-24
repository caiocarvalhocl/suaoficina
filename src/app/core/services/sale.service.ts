import { Injectable, inject } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { environment } from "@env/environment";
import { Page } from "@shared/types/Page";
import { PageRequest, buildListParams } from "@shared/utils/list-query.util";
import type { FiscalDocumentSummary } from "./fiscal-document.service";
import { NewPaymentMethod } from "./payment.service";

export type SaleStatus = "COMPLETED" | "CANCELLED";

export interface SaleRequest {
  clientId: number | null;
  customerName: string | null;
  discountAmount: number;
  notes: string;
  items: { productId: number; quantity: number }[];
  payments: { method: NewPaymentMethod; amount: number }[];
}

export interface Sale {
  id: number;
  fiscalDocuments?: FiscalDocumentSummary[] | null;
  status: SaleStatus;
  clientId: number | null;
  clientName: string | null;
  customerName: string | null;
  discountAmount: number;
  subtotalAmount: number;
  totalAmount: number;
  notes: string | null;
  userId: number;
  userName: string;
  createdAt: string;
  cancelledAt: string | null;
  cancelledBy: number | null;
  cancelledByName: string | null;
  cancellationReason: string | null;
  cancelled: boolean;
  items: { id: number; productId: number; description: string; unitPrice: number; quantity: number; lineTotal: number }[];
  payments: { id: number; method: NewPaymentMethod; amount: number; paidAt: string; reversedAt: string | null; reversalReason: string | null; reversed: boolean }[];
}

export type SaleQuery = PageRequest & {
  status?: SaleStatus | null;
  clientId?: number | null;
  search?: string;
  createdFrom?: string;
  createdTo?: string;
};

export const SALE_STATUS_LABELS: Record<SaleStatus, string> = {
  COMPLETED: "Concluída",
  CANCELLED: "Cancelada",
};

@Injectable({ providedIn: "root" })
export class SaleService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/sales`;

  findAll(query: SaleQuery = {}) {
    const { page, size, sort, ...filters } = query;
    return this.http.get<Page<Sale>>(this.url, { params: buildListParams({ page, size, sort }, filters) });
  }

  findById(id: number) {
    return this.http.get<Sale>(`${this.url}/${id}`);
  }

  create(request: SaleRequest, key: string) {
    return this.http.post<Sale>(this.url, request, { headers: { "Idempotency-Key": key } });
  }

  cancel(id: number, reason: string) {
    return this.http.post<Sale>(`${this.url}/${id}/cancel`, { reason });
  }
}
