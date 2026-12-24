export interface WorkshopIdentity {
  name: string | null;
  address?: string | null;
  phone?: string | null;
  cnpj?: string;
  document?: string | null;
  email?: string | null;
  city?: string | null;
  state?: string | null;
}

import type { FiscalAddress, TaxRegime } from "@core/services/fiscal.service";

export interface WorkshopSettings extends FiscalAddress {
  legalName?: string | null;
  municipalRegistration?: string | null;
  taxRegime?: TaxRegime | null;
  mei?: boolean | null;
  cnae?: string | null;
  serviceCode?: string | null;
  issRate?: number | null;
  zipCode?: string | null;
  defaultCfop?: string | null;
  readonly fiscalEnvironment?: "SIMULACAO";
  name: string | null;
  document: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
}

export const WORKSHOP: WorkshopIdentity = { name: "SuaOficina" };

export const BRAZILIAN_STATES = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG",
  "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
];

export const EMPTY_WORKSHOP: WorkshopSettings = {
  name: null, document: null, phone: null, email: null, address: null, city: null, state: null,
};
