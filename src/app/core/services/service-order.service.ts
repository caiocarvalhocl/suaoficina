import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';
import { Page } from '@shared/types/Page';
import { PageRequest, buildListParams } from '@shared/utils/list-query.util';
import type { PaymentStatus } from './payment.service';

export type ServiceOrderStatus =
  | 'QUOTE'
  | 'OPEN'
  | 'IN_PROGRESS'
  | 'WAITING_PARTS'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'REJECTED';
export type ServiceOrderDecisionType = 'APPROVED' | 'REJECTED';
export type ServiceOrderCancellationRequestStatus = 'PENDING' | 'APPROVED' | 'DENIED';
export type ServiceOrderItemType = 'SERVICE' | 'PART';
export type ItemCostStatus = 'KNOWN' | 'UNKNOWN' | 'NOT_APPLICABLE';

export type QuoteLinkStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED' | 'REVOKED';

export interface QuoteLink {
  link: string;
  expiresAt: string;
  emailSent: boolean;
}

export interface QuoteLinkState {
  status: QuoteLinkStatus;
  expiresAt: string;
  decidedAt: string | null;
}

export interface ServiceOrderItem {
  serviceCatalogId?: number | null;
  id?: number;
  type: ServiceOrderItemType;
  productId?: number;
  productName?: string;
  description: string;
  quantity: number;
  unitPrice: number;
  totalPrice?: number;
  unitCost?: number | null;
  totalCost?: number | null;
  costStatus?: ItemCostStatus | null;
  pendingApproval?: boolean;
}

export type FuelLevel = "EMPTY" | "QUARTER" | "HALF" | "THREE_QUARTERS" | "FULL";

export interface ServiceOrder {
  reportedProblem?: string | null;
  fuelLevel?: FuelLevel | null;
  accessories?: string | null;
  expectedDeliveryAt?: string | null;
  warrantyDays?: number | null;
  warrantyTerms?: string | null;
  id?: number;
  clientId: number;
  clientName?: string;
  vehicleId: number;
  vehiclePlate?: string;
  vehicleModel?: string;
  userId?: number;
  userName?: string;
  responsibleId?: number | null;
  responsibleName?: string | null;
  status?: ServiceOrderStatus;
  entryMileage?: number;
  servicesAmount?: number;
  partsAmount?: number;
  discountAmount?: number;
  totalAmount?: number;
  costAmount?: number | null;
  marginAmount?: number | null;
  unknownCostItems?: number | null;
  paymentStatus?: PaymentStatus | null;
  paidAmount?: number | null;
  remainingAmount?: number | null;
  notes?: string;
  createdAt?: string;
  completedAt?: string;
  completionNotifiedAt?: string | null;
  approvedAt?: string | null;
  approvedByUserId?: number | null;
  approvedByUserName?: string | null;
  approvedTotal?: number | null;
  hasPendingAddendum?: boolean;
  pendingAddendumTotal?: number;
  cancellationRequestPending?: boolean;
  cancellationRequestReason?: string | null;
  cancellationRequestedByUserName?: string | null;
  cancellationRequestedAt?: string | null;
  items?: ServiceOrderItem[];
}

export interface ServiceOrderCancellationRequest {
  id: number;
  serviceOrderId: number;
  reason: string;
  status: ServiceOrderCancellationRequestStatus;
  requestedByUserId: number;
  requestedByUserName: string;
  requestedAt: string;
  decidedByUserId: number | null;
  decidedByUserName: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
}

export interface ServiceOrderFilters {
  search?: string | null;
  status?: ServiceOrderStatus | null;
  paymentStatus?: PaymentStatus | null;
  responsibleId?: number | null;
  cancellationRequested?: boolean | null;
  clientId?: number | null;
  vehicleId?: number | null;
  productId?: number | null;
  createdFrom?: string | null;
  createdTo?: string | null;
  completedFrom?: string | null;
  completedTo?: string | null;
  expectedFrom?: string | null;
  expectedTo?: string | null;
}

export type ServiceOrderQuery = ServiceOrderFilters & PageRequest;

export const SERVICE_ORDER_SORTABLE_FIELDS = [
  'id',
  'createdAt',
  'completedAt',
  'expectedDeliveryAt',
  'status',
  'totalAmount',
  'client.name',
  'vehicle.licensePlate',
  'vehicle.model',
  'responsible.name',
] as const;

export interface ServiceOrderDecision {
  id: number;
  serviceOrderId: number;
  decision: ServiceOrderDecisionType;
  scope?: 'ORDER' | 'ADDENDUM';
  channel?: 'STAFF' | 'LINK';
  decidedAt: string;
  decidedByUserId: number | null;
  decidedByUserName: string | null;
  totalAmount: number;
  reason: string | null;
}

export interface ServiceOrderRequest extends Pick<ServiceOrder, "reportedProblem" | "fuelLevel" | "accessories" | "expectedDeliveryAt" | "warrantyDays" | "warrantyTerms"> {
  clientId: number;
  vehicleId: number;
  responsibleId?: number | null;
  entryMileage?: number;
  notes?: string;
  discountAmount?: number;
  items?: ServiceOrderItem[];
}

@Injectable({ providedIn: 'root' })
export class ServiceOrderService {
  private apiUrl = `${environment.apiUrl}/service-orders`;

  constructor(private http: HttpClient) {}

  findAll(query: ServiceOrderQuery = {}): Observable<Page<ServiceOrder>> {
    const { page, size, sort, ...filters } = query;
    const params = buildListParams({ page, size, sort }, filters);
    return this.http.get<Page<ServiceOrder>>(this.apiUrl, { params });
  }

  findById(id: number): Observable<ServiceOrder> {
    return this.http.get<ServiceOrder>(`${this.apiUrl}/${id}`);
  }

  findByVehicle(
    vehicleId: number,
    page = 0,
    size = 20,
    sort: PageRequest['sort'] = null,
  ): Observable<Page<ServiceOrder>> {
    const params = buildListParams({ page, size, sort });
    return this.http.get<Page<ServiceOrder>>(`${this.apiUrl}/vehicle/${vehicleId}`, { params });
  }

  create(request: ServiceOrderRequest): Observable<ServiceOrder> {
    return this.http.post<ServiceOrder>(this.apiUrl, request);
  }

  update(id: number, request: ServiceOrderRequest): Observable<ServiceOrder> {
    return this.http.put<ServiceOrder>(`${this.apiUrl}/${id}`, request);
  }

  addItem(osId: number, item: ServiceOrderItem): Observable<ServiceOrder> {
    return this.http.post<ServiceOrder>(`${this.apiUrl}/${osId}/items`, item);
  }

  removeItem(osId: number, itemId: number): Observable<ServiceOrder> {
    return this.http.delete<ServiceOrder>(`${this.apiUrl}/${osId}/items/${itemId}`);
  }

  changeStatus(id: number, status: ServiceOrderStatus): Observable<ServiceOrder> {
    return this.http.patch<ServiceOrder>(`${this.apiUrl}/${id}/status`, { status });
  }

  resendNotification(id: number): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/${id}/notifications/resend`, null);
  }

  createQuoteLink(id: number): Observable<QuoteLink> {
    return this.http.post<QuoteLink>(`${this.apiUrl}/${id}/quote-link`, null);
  }

  getQuoteLink(id: number): Observable<QuoteLinkState> {
    return this.http.get<QuoteLinkState>(`${this.apiUrl}/${id}/quote-link`);
  }

  approve(id: number): Observable<ServiceOrder> {
    return this.http.post<ServiceOrder>(`${this.apiUrl}/${id}/approval`, null);
  }

  reject(id: number, reason?: string): Observable<ServiceOrder> {
    const body = reason ? { reason } : {};
    return this.http.post<ServiceOrder>(`${this.apiUrl}/${id}/rejection`, body);
  }

  findDecisions(id: number): Observable<ServiceOrderDecision[]> {
    return this.http.get<ServiceOrderDecision[]>(`${this.apiUrl}/${id}/decisions`);
  }

  findCancellationRequests(id: number): Observable<ServiceOrderCancellationRequest[]> {
    return this.http.get<ServiceOrderCancellationRequest[]>(
      `${this.apiUrl}/${id}/cancellation-requests`,
    );
  }

  requestCancellation(id: number, reason: string): Observable<ServiceOrder> {
    return this.http.post<ServiceOrder>(`${this.apiUrl}/${id}/cancellation-requests`, { reason });
  }

  approveCancellation(id: number): Observable<ServiceOrder> {
    return this.http.post<ServiceOrder>(
      `${this.apiUrl}/${id}/cancellation-requests/approval`,
      null,
    );
  }

  denyCancellation(id: number, reason?: string): Observable<ServiceOrder> {
    const body = reason ? { reason } : {};
    return this.http.post<ServiceOrder>(
      `${this.apiUrl}/${id}/cancellation-requests/denial`,
      body,
    );
  }

  countByStatus(status: ServiceOrderStatus): Observable<{ count: number }> {
    const params = new HttpParams().set('status', status);
    return this.http.get<{ count: number }>(`${this.apiUrl}/count`, { params });
  }
}
