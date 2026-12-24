import type { Supplier } from "../services/supplier.service";
import { documentDigits, formatDocument, isValidDocument } from "../../shared/utils/document.util";
import { DemoHttpError } from "./demo-http-error";
import type { FieldErrors } from "./demo-validation";

export function validateSupplier(body: Supplier): FieldErrors {
  const errors: FieldErrors = {};
  if (!body.name?.trim()) errors["name"] = "Nome é obrigatório";
  else if (body.name.length > 120) errors["name"] = "Nome deve ter no máximo 120 caracteres";
  if ((body.phone?.length ?? 0) > 20) errors["phone"] = "Telefone deve ter no máximo 20 caracteres";
  if ((body.email?.length ?? 0) > 150) errors["email"] = "E-mail deve ter no máximo 150 caracteres";
  else if (body.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) errors["email"] = "E-mail inválido";
  if ((body.notes?.length ?? 0) > 500) errors["notes"] = "Observações devem ter no máximo 500 caracteres";
  if (body.document && documentDigits(body.document).length > 18) errors["document"] = "Documento deve ter no máximo 18 caracteres";
  return errors;
}

export function normalizeSupplier(body: Supplier, suppliers: Supplier[], id?: number): Supplier {
  const document = body.document?.trim() ? documentDigits(body.document) : undefined;
  if (document && !isValidDocument(document)) throw DemoHttpError.badRequest("CPF ou CNPJ inválido");
  if (document && suppliers.some(item => item.id !== id && documentDigits(item.document ?? "") === document)) {
    throw DemoHttpError.badRequest("CPF ou CNPJ já cadastrado em outro fornecedor");
  }
  return { name: body.name.trim(), document: document ? formatDocument(document) : undefined, phone: body.phone, email: body.email, notes: body.notes };
}
