import { BRAZILIAN_STATES, WorkshopSettings } from "../config/workshop";
import { FiscalReadiness, FiscalRegistryReadiness, Municipality } from "../services/fiscal.service";
import { fiscalValid, FISCAL_PATTERNS, FISCAL_MESSAGES, FiscalField } from "../../shared/utils/fiscal.util";
import { documentDigits, isValidDocument } from "../../shared/utils/document.util";
import { Client } from "../services/client.service";
import { Product } from "../services/product.service";
import { DemoDatabase } from "./demo-data";
import { DemoHttpError } from "./demo-http-error";
import { FieldErrors, ValidationBody } from "./demo-validation";

const municipalities: Municipality[] = [
  { code: "4314902", name: "Porto Alegre", state: "RS" },
  { code: "4304606", name: "Canoas", state: "RS" },
  { code: "4305108", name: "Caxias do Sul", state: "RS" },
  { code: "4314407", name: "Pelotas", state: "RS" },
  { code: "4316907", name: "Santa Maria", state: "RS" },
  { code: "3550308", name: "São Paulo", state: "SP" },
  { code: "3509502", name: "Campinas", state: "SP" },
  { code: "3518800", name: "Guarulhos", state: "SP" },
  { code: "3534401", name: "Osasco", state: "SP" },
  { code: "3548500", name: "Santos", state: "SP" },
  { code: "3543402", name: "Ribeirão Preto", state: "SP" },
  { code: "3304557", name: "Rio de Janeiro", state: "RJ" },
  { code: "3303302", name: "Niterói", state: "RJ" },
  { code: "3301702", name: "Duque de Caxias", state: "RJ" },
  { code: "3304904", name: "São Gonçalo", state: "RJ" },
  { code: "3106200", name: "Belo Horizonte", state: "MG" },
  { code: "3170206", name: "Uberlândia", state: "MG" },
  { code: "3136702", name: "Juiz de Fora", state: "MG" },
  { code: "3118601", name: "Contagem", state: "MG" },
  { code: "4106902", name: "Curitiba", state: "PR" },
  { code: "4113700", name: "Londrina", state: "PR" },
  { code: "4115200", name: "Maringá", state: "PR" },
  { code: "4104808", name: "Cascavel", state: "PR" },
  { code: "4205407", name: "Florianópolis", state: "SC" },
  { code: "4209102", name: "Joinville", state: "SC" },
  { code: "4202404", name: "Blumenau", state: "SC" },
  { code: "2927408", name: "Salvador", state: "BA" },
  { code: "2910800", name: "Feira de Santana", state: "BA" },
  { code: "2304400", name: "Fortaleza", state: "CE" },
  { code: "2611606", name: "Recife", state: "PE" },
  { code: "5208707", name: "Goiânia", state: "GO" },
  { code: "5300108", name: "Brasília", state: "DF" },
  { code: "1302603", name: "Manaus", state: "AM" },
  { code: "1501402", name: "Belém", state: "PA" },
  { code: "2111300", name: "São Luís", state: "MA" },
  { code: "2408102", name: "Natal", state: "RN" },
  { code: "2507507", name: "João Pessoa", state: "PB" },
  { code: "2704302", name: "Maceió", state: "AL" },
  { code: "3205309", name: "Vitória", state: "ES" },
  { code: "5002704", name: "Campo Grande", state: "MS" },
];
const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function searchMunicipalities(state: string, search: string, limit: number): Municipality[] {
  if (!BRAZILIAN_STATES.includes(state)) throw DemoHttpError.badRequest("UF inválida");
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw DemoHttpError.badRequest("Limite deve estar entre 1 e 50");
  return municipalities.filter(item => item.state === state && normalize(item.name).includes(normalize(search.trim())))
    .sort((a, b) => normalize(a.name).localeCompare(normalize(b.name), "pt-BR")).slice(0, limit);
}

export const CLIENT_FISCAL_FIELDS = ["stateRegistration", "icmsTaxpayerIndicator", "street", "number", "complement", "district", "cityCode", "zipCode"];
export const PRODUCT_FISCAL_FIELDS = ["ncm", "cest", "origin", "cfop", "icmsCode", "pisCst", "cofinsCst", "commercialUnit"];

export function normalizeFiscal(body: ValidationBody, fields: string[] = []): Record<string, unknown> {
  const result = { ...Object.fromEntries(fields.map(field => [field, null])), ...body };
  for (const field of Object.keys(FISCAL_PATTERNS)) {
    const value = result[field];
    if (typeof value === "string") result[field] = value.trim() || null;
  }
  if (typeof result["ncm"] === "string" && /^\d{4}\.\d{2}\.\d{2}$/.test(result["ncm"])) {
    result["ncm"] = result["ncm"].replace(/\./g, "");
  }
  if (typeof result["zipCode"] === "string" && /^\d{5}-\d{3}$/.test(result["zipCode"])) {
    result["zipCode"] = result["zipCode"].replace("-", "");
  }
  if (typeof result["commercialUnit"] === "string") result["commercialUnit"] = result["commercialUnit"].toUpperCase();
  return result;
}

export function validateFiscal(body: ValidationBody): FieldErrors {
  const errors: FieldErrors = {};
  for (const field of Object.keys(FISCAL_PATTERNS) as FiscalField[]) {
    if (!fiscalValid(field, body?.[field])) errors[field] = FISCAL_MESSAGES[field];
  }
  if (typeof body?.["issRate"] === "number" && errors["issRate"]) {
    errors["issRate"] = body["issRate"] < 0 || body["issRate"] > 5 ? "ISS deve estar entre 0 e 5" : "ISS deve ter até 4 casas decimais";
  }
  if (body?.["mei"] != null && typeof body["mei"] !== "boolean") errors["mei"] = "MEI inválido";
  if (Object.keys(errors).length === 0 && body?.["cityCode"]) {
    const item = municipalities.find(item => item.code === body["cityCode"]);
    if (!item) throw DemoHttpError.badRequest("Município não encontrado no catálogo IBGE");
    if (body["state"] && item.state !== body["state"]) throw DemoHttpError.badRequest("Município não pertence à UF informada");
  }
  return errors;
}

const workshopFields = {
  legalName: "Razão social", stateRegistration: "Inscrição estadual", taxRegime: "Regime tributário",
};
const addressFields = {
  street: "Logradouro", number: "Número", district: "Bairro", city: "Cidade",
};
const productFields = {
  ncm: "NCM", origin: "Origem", cfop: "CFOP", icmsCode: "Código ICMS",
  pisCst: "CST PIS", cofinsCst: "CST COFINS",
};

type FiscalAddress = Pick<WorkshopSettings, "street" | "number" | "district" | "city" | "state" | "cityCode" | "zipCode">;
type RegistryEntry = { id?: number; name: string };

function blank(value: unknown): boolean {
  return value == null || (typeof value === "string" && !value.trim());
}

function missingFields<T extends object>(record: T, labels: Partial<Record<keyof T, string>>): string[] {
  return (Object.keys(labels) as (keyof T)[]).filter(key => blank(record[key])).map(key => labels[key]!);
}

function missingAddress(record: FiscalAddress): string[] {
  const fields = missingFields(record, addressFields);
  if (!record.state || !BRAZILIAN_STATES.includes(record.state)) fields.push("UF");
  if (!municipalities.some(item => item.code === record.cityCode && item.state === record.state)) fields.push("Código IBGE");
  if (blank(record.zipCode) || !fiscalValid("zipCode", normalizeFiscal({ zipCode: record.zipCode })["zipCode"])) fields.push("CEP");
  return fields;
}

export function missingWorkshop(workshop: WorkshopSettings, services = true): string[] {
  const fields: string[] = [];
  if (!workshop.document || !isValidDocument(workshop.document) || documentDigits(workshop.document).length !== 14) fields.push("CNPJ");
  fields.push(...missingFields(workshop, workshopFields), ...missingAddress(workshop));
  if (services) fields.push(...missingFields(workshop, { serviceCode: "Código de serviço", issRate: "Alíquota ISS" }));
  return fields;
}

export function missingProduct(product: Product, defaultCfop?: string | null): string[] {
  const fields = missingFields(product, productFields);
  if (blank(product.commercialUnit) && blank(product.unit)) fields.push("Unidade comercial");
  return defaultCfop ? fields.filter(field => field !== "CFOP") : fields;
}

export function missingClient(client: Client): string[] {
  const fields = missingFields(client, { name: "Nome" });
  if (!client.documentNumber || !isValidDocument(client.documentNumber)) fields.push("CPF ou CNPJ");
  fields.push(...missingAddress({ ...client, city: client.city ?? null, state: client.state ?? null }));
  fields.push(...missingFields(client, { icmsTaxpayerIndicator: "Indicador de contribuinte ICMS" }));
  return fields;
}

function registry<T extends RegistryEntry>(rows: T[], getMissing: (row: T) => string[]): FiscalRegistryReadiness {
  const missing = [...rows].sort((a, b) => a.id! - b.id!)
    .map(row => ({ id: row.id!, name: row.name, fields: getMissing(row) })).filter(row => row.fields.length > 0);
  return { total: rows.length, ready: rows.length - missing.length, missing: missing.slice(0, 50) };
}

export function fiscalReadiness(workshop: WorkshopSettings, db: DemoDatabase): FiscalReadiness {
  const missing = missingWorkshop(workshop);
  return {
    workshop: { ready: missing.length === 0, missing },
    products: registry(db.products.filter(product => product.active), missingProduct),
    clients: registry(db.clients.filter(client => client.active), missingClient),
  };
}
