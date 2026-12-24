import { Injectable } from "@angular/core";
import { HttpClient, HttpParams } from "@angular/common/http";
import { Observable, expand, reduce } from "rxjs";
import { environment } from "@env/environment";
import { Page } from "@shared/types/Page";

export interface Supplier {
  id?: number;
  name: string;
  document?: string;
  phone?: string;
  email?: string;
  notes?: string;
  active?: boolean;
}

@Injectable({ providedIn: "root" })
export class SupplierService {
  private apiUrl = `${environment.apiUrl}/suppliers`;

  constructor(private http: HttpClient) {}

  findAll(page = 0, size = 20, search?: string, active?: boolean | null): Observable<Page<Supplier>> {
    let params = new HttpParams().set("page", page).set("size", size);
    if (search) params = params.set("search", search);
    if (active != null) params = params.set("active", active);
    return this.http.get<Page<Supplier>>(this.apiUrl, { params });
  }

  findAllActive(): Observable<Supplier[]> {
    return this.findAll(0, 20, undefined, true).pipe(
      expand(page => page.number + 1 < page.totalPages
        ? this.findAll(page.number + 1, 20, undefined, true)
        : []),
      reduce((items, page) => [...items, ...page.content], [] as Supplier[]),
    );
  }

  findById(id: number): Observable<Supplier> {
    return this.http.get<Supplier>(`${this.apiUrl}/${id}`);
  }

  create(item: Supplier): Observable<Supplier> {
    return this.http.post<Supplier>(this.apiUrl, item);
  }

  update(id: number, item: Supplier): Observable<Supplier> {
    return this.http.put<Supplier>(`${this.apiUrl}/${id}`, item);
  }

  toggleStatus(id: number): Observable<Supplier> {
    return this.http.patch<Supplier>(`${this.apiUrl}/${id}/toggle-status`, {});
  }

  count(): Observable<{ count: number }> {
    return this.http.get<{ count: number }>(`${this.apiUrl}/count`);
  }
}
