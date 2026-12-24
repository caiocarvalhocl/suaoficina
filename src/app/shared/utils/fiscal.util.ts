import { FormControl, ValidatorFn } from "@angular/forms";

export const FISCAL_MASKS = {
  zipCode: "99999-999",
  ncm: "9999.99.99",
  cest: "9999999",
  cnae: "9999-9/99",
  serviceCode: "99.99",
};

export const FISCAL_PATTERNS = {
  legalName: /^.{1,120}$/,
  municipalRegistration: /^[A-Za-z0-9]{1,15}$/,
  street: /^.{1,80}$/,
  number: /^.{1,10}$/,
  complement: /^.{1,60}$/,
  district: /^.{1,60}$/,
  zipCode: /^\d{8}$/,
  stateRegistration: /^(?:\d{2,14}|ISENTO)$/,
  ncm: /^\d{8}$/,
  cest: /^\d{7}$/,
  cfop: /^[123567]\d{3}$/,
  defaultCfop: /^[123567]\d{3}$/,
  cnae: /^\d{7}$/,
  serviceCode: /^\d{2}\.\d{2}$/,
  cityCode: /^\d{7}$/,
  icmsCode: /^\d{2,3}$/,
  pisCst: /^\d{2}$/,
  cofinsCst: /^\d{2}$/,
  commercialUnit: /^.{1,6}$/,
  issRate: /^(?:[0-4](?:\.\d{1,4})?|5(?:\.0{1,4})?)$/,
  origin: /^[0-8]$/,
  taxRegime: /^(SIMPLES_NACIONAL|SIMPLES_EXCESSO_SUBLIMITE|REGIME_NORMAL)$/,
  icmsTaxpayerIndicator: /^(CONTRIBUINTE|ISENTO|NAO_CONTRIBUINTE)$/,
};

export type FiscalField = keyof typeof FISCAL_PATTERNS;

export const FISCAL_MESSAGES: Record<FiscalField, string> = {
  legalName: "Razão social deve ter no máximo 120 caracteres",
  municipalRegistration: "IM deve ter até 15 caracteres alfanuméricos",
  street: "Logradouro deve ter no máximo 80 caracteres",
  number: "Número deve ter no máximo 10 caracteres",
  complement: "Complemento deve ter no máximo 60 caracteres",
  district: "Bairro deve ter no máximo 60 caracteres",
  zipCode: "CEP deve ter 8 dígitos",
  stateRegistration: "IE deve ter de 2 a 14 dígitos ou ser ISENTO",
  ncm: "NCM deve ter 8 dígitos",
  cest: "CEST deve ter 7 dígitos",
  cfop: "CFOP inválido",
  defaultCfop: "CFOP inválido",
  cnae: "CNAE deve ter 7 dígitos",
  serviceCode: "Código de serviço deve ter o formato NN.NN",
  cityCode: "Código IBGE deve ter 7 dígitos",
  icmsCode: "Código ICMS deve ter 2 ou 3 dígitos",
  pisCst: "CST PIS deve ter 2 dígitos",
  cofinsCst: "CST COFINS deve ter 2 dígitos",
  commercialUnit: "Unidade comercial deve ter no máximo 6 caracteres",
  issRate: "ISS deve estar entre 0 e 5 e ter até 4 casas decimais",
  origin: "Origem deve estar entre 0 e 8",
  taxRegime: "Regime tributário inválido",
  icmsTaxpayerIndicator: "Indicador de contribuinte ICMS inválido",
};

export function fiscalValid(field: FiscalField, value: unknown): boolean {
  if (value == null || (typeof value === "string" && !value.trim())) return true;
  if (field === "issRate" || field === "origin") return typeof value === "number" && FISCAL_PATTERNS[field].test(String(value));
  return typeof value === "string" && FISCAL_PATTERNS[field].test(value.trim());
}

export function fiscalValidator(field: FiscalField): ValidatorFn {
  return control => fiscalValid(field, control.value) ? null : { fiscalFormat: FISCAL_MESSAGES[field] };
}

export function fiscalControl<T = string>(field?: FiscalField): FormControl<T | null> {
  return new FormControl<T | null>(null, field ? fiscalValidator(field) : []);
}

export function fiscalDigits(value: string | null | undefined): string {
  return value?.replace(/[.\-/]/g, "") ?? "";
}

export const TAX_REGIMES = [
  { label: "Simples Nacional", value: "SIMPLES_NACIONAL" },
  { label: "Simples Nacional - excesso de sublimite", value: "SIMPLES_EXCESSO_SUBLIMITE" },
  { label: "Regime normal", value: "REGIME_NORMAL" },
];

export const ICMS_INDICATORS = [
  { label: "Contribuinte", value: "CONTRIBUINTE" },
  { label: "Isento", value: "ISENTO" },
  { label: "Não contribuinte", value: "NAO_CONTRIBUINTE" },
];

export const PRODUCT_ORIGINS = [
  "0 - Nacional",
  "1 - Estrangeira (importação direta)",
  "2 - Estrangeira (adquirida no mercado interno)",
  "3 - Nacional, importação 40% a 70%",
  "4 - Nacional, processos produtivos básicos",
  "5 - Nacional, importação até 40%",
  "6 - Estrangeira, importação direta sem similar nacional",
  "7 - Estrangeira, adquirida no mercado interno sem similar nacional",
  "8 - Nacional, importação superior a 70%",
].map((label, value) => ({ label, value }));
