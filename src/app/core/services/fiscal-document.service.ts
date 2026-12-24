import { Injectable, inject } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { environment } from "@env/environment";
import { Page } from "@shared/types/Page";
import { buildListParams, PageRequest } from "@shared/utils/list-query.util";

export type FiscalDocumentType = "NFE" | "NFSE";
export type FiscalDocumentStatus = "AUTHORIZED_SIMULATED" | "CANCELLED_SIMULATED";
export type XmlWrap = "none" | "batch";

export interface FiscalDocument {
  id: number;
  type: FiscalDocumentType;
  status: FiscalDocumentStatus;
  environment: "SIMULACAO";
  series: number;
  number: number;
  accessKey: string | null;
  protocol: string;
  issuedAt: string;
  total: number;
}

export type FiscalDocumentSummary = Pick<FiscalDocument, "id" | "type" | "number" | "series" | "status" | "issuedAt">;

export type FiscalDocumentRow = Omit<FiscalDocument, "environment" | "protocol"> & {
  orderId?: number | null;
  orderNumber?: number | null;
  saleId?: number | null;
  clientName: string;
};

export interface FiscalDocumentFilters {
  type?: FiscalDocumentType | null;
  status?: FiscalDocumentStatus | null;
  from?: string | null;
  to?: string | null;
}

export const FISCAL_TYPES = ["NFE", "NFSE"] as const;
export const FISCAL_STATUSES = ["AUTHORIZED_SIMULATED", "CANCELLED_SIMULATED"] as const;
export const FISCAL_SORT_FIELDS = ["id", "issuedAt", "number", "total", "status"] as const;
export const FISCAL_TYPE_LABELS: Record<FiscalDocumentType, string> = { NFE: "NF-e", NFSE: "NFS-e" };
export const FISCAL_STATUS_LABELS: Record<FiscalDocumentStatus, string> = {
  AUTHORIZED_SIMULATED: "Autorizada (simulação)",
  CANCELLED_SIMULATED: "Cancelada (simulação)",
};

@Injectable({ providedIn: "root" })
export class FiscalDocumentService {
  private readonly http = inject(HttpClient);
  private readonly url = environment.apiUrl;

  emit(orderId: number, type: FiscalDocumentType) {
    return this.http.post<FiscalDocument>(`${this.url}/service-orders/${orderId}/fiscal-documents`, { type });
  }

  emitForSale(saleId: number) {
    return this.http.post<FiscalDocument>(`${this.url}/sales/${saleId}/fiscal-documents`, {});
  }

  listByOrder(orderId: number) {
    return this.http.get<FiscalDocument[]>(`${this.url}/service-orders/${orderId}/fiscal-documents`);
  }

  list(query: FiscalDocumentFilters & PageRequest = {}) {
    const { page, size, sort, ...filters } = query;
    return this.http.get<Page<FiscalDocumentRow>>(`${this.url}/fiscal-documents`, { params: buildListParams({ page, size, sort }, filters) });
  }

  downloadXml(id: number, wrap: XmlWrap = "none") {
    return this.http.get(`${this.url}/fiscal-documents/${id}/xml`, { params: { wrap }, responseType: "text" });
  }

  cancel(id: number, reason: string) {
    return this.http.post<FiscalDocument>(`${this.url}/fiscal-documents/${id}/cancel`, { reason });
  }
}

export function saveFiscalXml(xml: string, id: number, wrap: XmlWrap = "none"): void {
  const url = URL.createObjectURL(new Blob([xml], { type: "application/xml" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `nota-${id}${wrap === "batch" ? "-lote" : ""}.xml`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

