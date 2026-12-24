import { BRAZILIAN_STATES, WorkshopSettings } from "../config/workshop";
import { documentDigits, isValidDocument } from "../../shared/utils/document.util";
import { FieldErrors, ValidationBody } from "./demo-validation";

export const DEMO_WORKSHOP: WorkshopSettings = {
  name: "SuaOficina Oficina Demo",
  legalName: "SuaOficina Oficina Demo Ltda",
  fiscalEnvironment: "SIMULACAO",
  document: "11222333000181",
  phone: "(11) 99999-1234",
  email: "oficina@example.com",
  address: "Rua das Motocicletas, 100",
  city: "São Paulo",
  state: "SP",
  cityCode: "3550308",
  street: "Rua das Motocicletas",
  number: "100",
  district: "Centro",
  zipCode: "01001000",
  taxRegime: "SIMPLES_NACIONAL",
};

export function normalizeWorkshop(body: ValidationBody): WorkshopSettings {
  const read = (field: string) => {
    const value = body?.[field];
    return typeof value === "string" ? value.trim() || null : null;
  };
  const document = read("document");
  return {
    legalName: read("legalName"), stateRegistration: read("stateRegistration"),
    municipalRegistration: read("municipalRegistration"),
    taxRegime: read("taxRegime") as WorkshopSettings["taxRegime"],
    mei: body?.["mei"] === true,
    cnae: read("cnae"), serviceCode: read("serviceCode"),
    issRate: typeof body?.["issRate"] === "number" ? body["issRate"] : null,
    defaultCfop: read("defaultCfop"), zipCode: read("zipCode"), street: read("street"),
    number: read("number"), complement: read("complement"), district: read("district"),
    cityCode: read("cityCode"), fiscalEnvironment: "SIMULACAO",
    name: read("name"), document: document ? documentDigits(document) : null,
    phone: read("phone"), email: read("email"), address: read("address"),
    city: read("city"), state: read("state"),
  };
}

export function validateWorkshop(settings: WorkshopSettings, originalDocument?: string | null): FieldErrors {
  const errors: FieldErrors = {};
  if (!settings.name) errors["name"] = "Nome é obrigatório";
  if (settings.document !== null && (!originalDocument || settings.document !== documentDigits(originalDocument)) && !isValidDocument(settings.document)) errors["document"] = "CPF ou CNPJ inválido";
  if (settings.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.email)) errors["email"] = "E-mail inválido";
  if (settings.state && !BRAZILIAN_STATES.includes(settings.state)) errors["state"] = "UF inválida";
  const limits = [
    ["name", 120, "Nome"], ["phone", 20, "Telefone"], ["email", 120, "E-mail"],
    ["address", 200, "Endereço"], ["city", 60, "Cidade"],
  ] as const;
  for (const [field, max, label] of limits) {
    if ((settings[field]?.length ?? 0) > max) errors[field] ??= `${label} deve ter no máximo ${max} caracteres`;
  }
  return errors;
}

