import { Injectable } from "@angular/core";
import { HttpClient, HttpParams } from "@angular/common/http";
import { Observable, map } from "rxjs";
import { environment } from "@env/environment";
import { Page } from "@shared/types/Page";
import { PageRequest, buildListParams } from "@shared/utils/list-query.util";
import { LOOKUP_PAGE_SIZE } from "@shared/utils/remote-lookup";
import { normalizeLicensePlate } from "@shared/utils/license-plate.util";

export interface Vehicle {
  id?: number;
  clientId: number;
  clientName?: string;
  licensePlate: string;
  brand: string;
  model: string;
  year?: string;
  color?: string;
  chassisNumber?: string;
  currentMileage?: number;
  revisionIntervalMonths?: number | null;
  revisionIntervalKm?: number | null;
  notes?: string;
  active?: boolean;
  createdAt?: string;
}

export type RevisionCriterion = "MONTHS" | "KM";

export interface VehicleRevision {
  clientId: number;
  clientName: string;
  clientPhone?: string | null;
  vehicleId: number;
  licensePlate: string;
  brand: string;
  model: string;
  lastServiceOrderId: number;
  lastServiceDate: string;
  lastServiceMileage?: number | null;
  currentMileage?: number | null;
  revisionIntervalMonths?: number | null;
  revisionIntervalKm?: number | null;
  monthsSinceLastService: number;
  kmSinceLastService?: number | null;
  triggeredBy: RevisionCriterion[];
}

export interface VehicleFilters {
  search?: string | null;
  active?: boolean | null;
  clientId?: number | null;
  brand?: string | null;
  model?: string | null;
  year?: string | null;
  createdFrom?: string | null;
  createdTo?: string | null;
}

export type VehicleQuery = VehicleFilters & PageRequest;

export const VEHICLE_SORTABLE_FIELDS = [
  "id",
  "licensePlate",
  "brand",
  "model",
  "year",
  "color",
  "currentMileage",
  "active",
  "createdAt",
  "client.name",
] as const;

function matchesVehicleTerm(vehicle: Vehicle, term: string): boolean {
  const text = term.trim().toLowerCase();
  if (!text) return true;
  const plate = normalizeLicensePlate(vehicle.licensePlate).replace("-", "").toLowerCase();
  return [plate, vehicle.brand, vehicle.model].some((field) =>
    (field ?? "").toLowerCase().includes(text.replace("-", "")),
  );
}

@Injectable({ providedIn: "root" })
export class VehicleService {
  private apiUrl = `${environment.apiUrl}/vehicles`;
  constructor(private http: HttpClient) {}

  findAll(query: VehicleQuery = {}): Observable<Page<Vehicle>> {
    const { page, size, sort, ...filters } = query;
    const params = buildListParams({ page, size, sort }, filters);
    return this.http.get<Page<Vehicle>>(this.apiUrl, { params });
  }

  search(term: string, clientId: number | null = null): Observable<Vehicle[]> {
    if (clientId === null) {
      return this.findAll({ page: 0, size: LOOKUP_PAGE_SIZE, search: term }).pipe(
        map((page) => page.content),
      );
    }
    return this.findByClient(clientId, true).pipe(
      map((vehicles) =>
        vehicles
          .filter((vehicle) => matchesVehicleTerm(vehicle, term))
          .slice(0, LOOKUP_PAGE_SIZE),
      ),
    );
  }

  findById(id: number): Observable<Vehicle> {
    return this.http.get<Vehicle>(`${this.apiUrl}/${id}`);
  }
  findByLicensePlate(licensePlate: string): Observable<Vehicle> {
    return this.http.get<Vehicle>(
      `${this.apiUrl}/license-plate/${encodeURIComponent(licensePlate)}`,
    );
  }
  findByClient(
    clientId: number,
    includeInactive = false,
  ): Observable<Vehicle[]> {
    let params = new HttpParams();
    if (includeInactive) {
      params = params.set("includeInactive", "true");
    }
    return this.http.get<Vehicle[]>(`${this.apiUrl}/client/${clientId}`, {
      params,
    });
  }
  create(vehicle: Vehicle): Observable<Vehicle> {
    return this.http.post<Vehicle>(this.apiUrl, vehicle);
  }
  update(id: number, vehicle: Vehicle): Observable<Vehicle> {
    return this.http.put<Vehicle>(`${this.apiUrl}/${id}`, vehicle);
  }
  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }

  toggleStatus(id: number): Observable<Vehicle> {
    return this.http.patch<Vehicle>(`${this.apiUrl}/${id}/toggle-status`, {});
  }

  findRevisionDue(page = 0, size = 20): Observable<Page<VehicleRevision>> {
    const params = new HttpParams()
      .set("page", page.toString())
      .set("size", size.toString());
    return this.http.get<Page<VehicleRevision>>(`${this.apiUrl}/revision-due`, {
      params,
    });
  }

  getActiveVehicles(): Observable<number> {
    return this.http.get<number>(`${this.apiUrl}/count`);
  }
}
