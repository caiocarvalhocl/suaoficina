import { Injectable } from "@angular/core";
import { HttpClient, HttpParams } from "@angular/common/http";
import { Observable, expand, reduce } from "rxjs";
import { environment } from "@env/environment";
import { Page } from "@shared/types/Page";

export interface ServiceCatalogItem {
  id?: number;
  name: string;
  description?: string;
  defaultPrice: number;
  active?: boolean;
}

@Injectable({ providedIn: "root" })
export class ServiceCatalogService {
  private apiUrl = `${environment.apiUrl}/service-catalog`;

  constructor(private http: HttpClient) {}

  findAll(page = 0, size = 20, search?: string, active?: boolean | null): Observable<Page<ServiceCatalogItem>> {
    let params = new HttpParams().set("page", page).set("size", size);
    if (search) params = params.set("search", search);
    if (active != null) params = params.set("active", active);
    return this.http.get<Page<ServiceCatalogItem>>(this.apiUrl, { params });
  }

  findAllActive(): Observable<ServiceCatalogItem[]> {
    return this.findAll(0, 20, undefined, true).pipe(
      expand(page => page.number + 1 < page.totalPages
        ? this.findAll(page.number + 1, 20, undefined, true)
        : []),
      reduce((items, page) => [...items, ...page.content], [] as ServiceCatalogItem[]),
    );
  }

  findById(id: number): Observable<ServiceCatalogItem> {
    return this.http.get<ServiceCatalogItem>(`${this.apiUrl}/${id}`);
  }

  create(item: ServiceCatalogItem): Observable<ServiceCatalogItem> {
    return this.http.post<ServiceCatalogItem>(this.apiUrl, item);
  }

  update(id: number, item: ServiceCatalogItem): Observable<ServiceCatalogItem> {
    return this.http.put<ServiceCatalogItem>(`${this.apiUrl}/${id}`, item);
  }

  toggleStatus(id: number): Observable<ServiceCatalogItem> {
    return this.http.patch<ServiceCatalogItem>(`${this.apiUrl}/${id}/toggle-status`, {});
  }
}
