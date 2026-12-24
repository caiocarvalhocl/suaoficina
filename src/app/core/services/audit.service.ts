import { Injectable, inject } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { environment } from "@env/environment";
import { Page } from "@shared/types/Page";
import { PageRequest, buildListParams } from "@shared/utils/list-query.util";

export interface AuditEvent {
  id: number;
  occurredAt: string;
  event: string;
  actorId: number | null;
  actorName: string | null;
  ip: string | null;
  details: string | null;
}

export interface AuditFilters {
  event?: string | null;
  actorId?: number | null;
  from?: string | null;
  to?: string | null;
}

@Injectable({ providedIn: "root" })
export class AuditService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/audit-events`;

  list(query: AuditFilters & PageRequest = {}) {
    const { page, size, sort, ...filters } = query;
    return this.http.get<Page<AuditEvent>>(this.url, { params: buildListParams({ page, size, sort }, filters) });
  }

  types() {
    return this.http.get<string[]>(`${this.url}/types`);
  }
}
