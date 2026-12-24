import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Observable, map } from "rxjs";
import { environment } from "@env/environment";
import { Page } from "@shared/types/Page";
import { PageRequest, buildListParams } from "@shared/utils/list-query.util";
import { SortState } from "@shared/utils/list-sort.util";
import { LOOKUP_PAGE_SIZE } from "@shared/utils/remote-lookup";

export { Page };

export interface Product {
  ncm?: string | null;
  cest?: string | null;
  origin?: number | null;
  cfop?: string | null;
  icmsCode?: string | null;
  pisCst?: string | null;
  cofinsCst?: string | null;
  commercialUnit?: string | null;
  id?: number;
  name: string;
  description?: string;
  barcode?: string;
  categoryId?: number;
  categoryName?: string;
  costPrice?: number;
  salePrice: number;
  stockQuantity: number;
  minimumStock?: number;
  unit?: string;
  active?: boolean;
  lowStock?: boolean;
  createdAt?: string;
}

export type MovementType = "IN" | "OUT" | "ADJUSTMENT";
export type StockSituation = "LOW" | "ZERO" | "NORMAL";

export interface StockMovement {
  saleId?: number | null;
  supplierId?: number;
  supplierName?: string;
  unitCost?: number;
  costPriceBefore?: number | null;
  costPriceAfter?: number | null;
  invoiceNumber?: string;
  id?: number;
  productId?: number;
  productName?: string;
  type: MovementType;
  quantity: number;
  previousQuantity?: number;
  newQuantity?: number;
  reason?: string;
  userId?: number;
  userName?: string;
  createdAt?: string;
}

export interface ProductFilters {
  search?: string | null;
  active?: boolean | null;
  categoryId?: number | null;
  stockSituation?: StockSituation | null;
  movementType?: MovementType | null;
  movementFrom?: string | null;
  movementTo?: string | null;
}

export type ProductQuery = ProductFilters & PageRequest;

export const PRODUCT_SORTABLE_FIELDS = [
  "id",
  "name",
  "barcode",
  "salePrice",
  "stockQuantity",
  "minimumStock",
  "unit",
  "active",
  "createdAt",
  "category.name",
] as const;

export const STOCK_MOVEMENT_SORTABLE_FIELDS = [
  "id",
  "createdAt",
  "type",
  "quantity",
  "previousQuantity",
  "newQuantity",
] as const;

@Injectable({ providedIn: "root" })
export class ProductService {
  private apiUrl = `${environment.apiUrl}/products`;

  constructor(private http: HttpClient) {}

  findAll(query: ProductQuery = {}): Observable<Page<Product>> {
    const { page, size, sort, ...filters } = query;
    const params = buildListParams({ page, size, sort }, filters);
    return this.http.get<Page<Product>>(this.apiUrl, { params });
  }

  search(term: string, includeInactive = false): Observable<Product[]> {
    return this.findAll({
      search: term,
      active: includeInactive ? null : true,
      page: 0,
      size: LOOKUP_PAGE_SIZE,
    }).pipe(map((page) => page.content));
  }

  findById(id: number): Observable<Product> {
    return this.http.get<Product>(`${this.apiUrl}/${id}`);
  }

  findByBarcode(barcode: string): Observable<Product> {
    return this.http.get<Product>(
      `${this.apiUrl}/barcode/${encodeURIComponent(barcode)}`,
    );
  }

  findLowStock(): Observable<Product[]> {
    return this.http.get<Product[]>(`${this.apiUrl}/low-stock`);
  }

  countLowStock(): Observable<{ count: number }> {
    return this.http.get<{ count: number }>(`${this.apiUrl}/low-stock/count`);
  }

  create(product: Product): Observable<Product> {
    return this.http.post<Product>(this.apiUrl, product);
  }

  update(id: number, product: Product): Observable<Product> {
    return this.http.put<Product>(`${this.apiUrl}/${id}`, product);
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }

  toggleStatus(id: number): Observable<Product> {
    return this.http.patch<Product>(`${this.apiUrl}/${id}/toggle-status`, {});
  }

  addStockMovement(
    productId: number,
    movement: Partial<StockMovement>,
  ): Observable<StockMovement> {
    return this.http.post<StockMovement>(
      `${this.apiUrl}/${productId}/stock`,
      movement,
    );
  }

  getStockHistory(
    productId: number,
    page = 0,
    size = 20,
    sort?: SortState | null,
  ): Observable<Page<StockMovement>> {
    const params = buildListParams({ page, size, sort });
    return this.http.get<Page<StockMovement>>(
      `${this.apiUrl}/${productId}/stock/history`,
      { params },
    );
  }
}
