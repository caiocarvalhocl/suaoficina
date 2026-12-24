import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { environment } from "@env/environment";
import { Observable } from "rxjs";
import type { ServiceOrderDecisionType, ServiceOrderItemType } from "./service-order.service";

export interface PublicQuote {
  workshopName: string;
  addendum?: boolean;
  orderNumber: number;
  clientFirstName?: string;
  vehicle: { brand: string; model: string; plate: string };
  items: { type: ServiceOrderItemType; description: string; quantity: number; unitPrice: number; totalPrice: number; pendingApproval?: boolean }[];
  discount: number;
  total: number;
  expiresAt: string;
  decision: ServiceOrderDecisionType | null;
}

@Injectable({ providedIn: "root" })
export class PublicQuoteService {
  private readonly apiUrl = `${environment.apiUrl}/public/quotes`;

  constructor(private http: HttpClient) {}

  get(token: string): Observable<PublicQuote> {
    return this.http.get<PublicQuote>(this.url(token));
  }

  approve(token: string): Observable<PublicQuote> {
    return this.http.post<PublicQuote>(`${this.url(token)}/approve`, null);
  }

  reject(token: string, reason?: string): Observable<PublicQuote> {
    return this.http.post<PublicQuote>(`${this.url(token)}/reject`, reason ? { reason } : {});
  }

  private url(token: string): string {
    return `${this.apiUrl}/${encodeURIComponent(token)}`;
  }
}
