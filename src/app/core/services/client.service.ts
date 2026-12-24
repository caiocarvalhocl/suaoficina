import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Observable, map } from "rxjs";
import { environment } from "@env/environment";
import { Page } from "@shared/types/Page";
import { PageRequest, buildListParams } from "@shared/utils/list-query.util";
import { LOOKUP_PAGE_SIZE } from "@shared/utils/remote-lookup";

export { Page };

import type { FiscalAddress, IcmsTaxpayerIndicator } from "./fiscal.service";

export interface Client extends FiscalAddress {
  icmsTaxpayerIndicator?: IcmsTaxpayerIndicator | null;
  id?: number;
  name: string;
  documentNumber?: string;
  phone?: string;
  email?: string;
  emailNotifications?: boolean;
  address?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  notes?: string;
  active?: boolean;
  createdAt?: string;
  totalVehicles?: number;
}

export interface ClientFilters {
  search?: string | null;
  active?: boolean | null;
  createdFrom?: string | null;
  createdTo?: string | null;
}

export type ClientQuery = ClientFilters & PageRequest;

export const CLIENT_SORTABLE_FIELDS = [
  "id",
  "name",
  "documentNumber",
  "phone",
  "email",
  "city",
  "state",
  "active",
  "createdAt",
] as const;

@Injectable({ providedIn: "root" })
export class ClientService {
  private apiUrl = `${environment.apiUrl}/clients`;
  constructor(private http: HttpClient) {}

  findAll(query: ClientQuery = {}): Observable<Page<Client>> {
    const { page, size, sort, ...filters } = query;
    const params = buildListParams({ page, size, sort }, filters);
    return this.http.get<Page<Client>>(this.apiUrl, { params });
  }

  search(term: string, includeInactive = false): Observable<Client[]> {
    return this.findAll({
      page: 0,
      size: LOOKUP_PAGE_SIZE,
      search: term,
      active: includeInactive ? null : true,
    }).pipe(map((page) => page.content));
  }

  findById(id: number): Observable<Client> {
    return this.http.get<Client>(`${this.apiUrl}/${id}`);
  }
  create(client: Client): Observable<Client> {
    return this.http.post<Client>(this.apiUrl, client);
  }
  update(id: number, client: Client): Observable<Client> {
    return this.http.put<Client>(`${this.apiUrl}/${id}`, client);
  }
  toggleStatus(id: number): Observable<Client> {
    return this.http.patch<Client>(`${this.apiUrl}/${id}/toggle-status`, {});
  }

  getActiveClients(): Observable<number> {
    return this.http.get<number>(`${this.apiUrl}/count`);
  }
}
