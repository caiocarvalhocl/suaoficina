import { Injectable, inject } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Observable } from "rxjs";
import { environment } from "@env/environment";

export type TaxRegime = "SIMPLES_NACIONAL" | "SIMPLES_EXCESSO_SUBLIMITE" | "REGIME_NORMAL";
export type IcmsTaxpayerIndicator = "CONTRIBUINTE" | "ISENTO" | "NAO_CONTRIBUINTE";

export interface FiscalAddress {
  stateRegistration?: string | null;
  street?: string | null;
  number?: string | null;
  complement?: string | null;
  district?: string | null;
  cityCode?: string | null;
}

export interface Municipality {
  code: string;
  name: string;
  state: string;
}

export interface FiscalPending {
  id: number;
  name: string;
  fields: string[];
}

export interface FiscalRegistryReadiness {
  total: number;
  ready: number;
  missing: FiscalPending[];
}

export interface FiscalReadiness {
  workshop: { ready: boolean; missing: string[] };
  products: FiscalRegistryReadiness;
  clients: FiscalRegistryReadiness;
}

@Injectable({ providedIn: "root" })
export class FiscalService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/fiscal`;

  municipalities(state: string, search: string, limit = 20): Observable<Municipality[]> {
    return this.http.get<Municipality[]>(`${this.url}/municipalities`, { params: { state, search, limit } });
  }

  readiness(): Observable<FiscalReadiness> {
    return this.http.get<FiscalReadiness>(`${this.url}/readiness`);
  }
}
