import type { Product, StockMovement } from "../services/product.service";
import type { Supplier } from "../services/supplier.service";
import { DemoHttpError } from "./demo-http-error";
import { MALFORMED_PARAMETER_MESSAGE } from "./demo-list-query";
import type { FieldErrors } from "./demo-validation";

export function validatePurchase(body: Partial<StockMovement>): FieldErrors {
  const errors: FieldErrors = {};
  if (body.type == null) errors["type"] = "Tipo de movimentação é obrigatório";
  else if (!["IN", "OUT", "ADJUSTMENT"].includes(body.type)) throw DemoHttpError.badRequest(MALFORMED_PARAMETER_MESSAGE);
  if (body.quantity == null) errors["quantity"] = "Quantidade é obrigatória";
  else if (typeof body.quantity !== "number" || !Number.isInteger(body.quantity)) throw DemoHttpError.badRequest(MALFORMED_PARAMETER_MESSAGE);
  else if (body.quantity < 0) errors["quantity"] = "Quantidade deve ser maior ou igual a zero";
  else if (body.quantity > 1000000) errors["quantity"] = "Quantidade deve ser no máximo 1.000.000";
  if ((body.reason?.length ?? 0) > 255) errors["reason"] = "Motivo deve ter no máximo 255 caracteres";
  if (body.unitCost != null && body.unitCost < 0.01) errors["unitCost"] = "Custo unitário deve ser maior que zero";
  else if (body.unitCost != null && (body.unitCost >= 100000000 || !Number.isInteger(Number((body.unitCost * 100).toFixed(6))))) {
    errors["unitCost"] = "Valor deve ter no máximo 2 casas decimais";
  }
  if ((body.invoiceNumber?.length ?? 0) > 60) errors["invoiceNumber"] = "Documento de compra deve ter no máximo 60 caracteres";
  return errors;
}

export function purchaseDetails(body: Partial<StockMovement>, suppliers: Supplier[]) {
  if (body.type !== "IN" && (body.supplierId != null || body.unitCost != null || body.invoiceNumber != null)) {
    throw DemoHttpError.badRequest("Fornecedor, custo e documento só valem em entradas");
  }
  const supplier = suppliers.find(item => item.id === body.supplierId);
  if (body.supplierId != null && !supplier) throw DemoHttpError.notFound(`Fornecedor não encontrado com id: ${body.supplierId}`);
  if (supplier && !supplier.active) throw DemoHttpError.badRequest("Fornecedor inativo");
  return { supplierId: supplier?.id, supplierName: supplier?.name, unitCost: body.unitCost, invoiceNumber: body.invoiceNumber };
}

export function weightedCost(product: Product, quantity: number, unitCost: number): number {
  const previous = BigInt(Math.max(product.stockQuantity, 0));
  const incoming = BigInt(quantity);
  const priorCost = product.costPrice ?? unitCost;
  const total = previous + incoming;
  const cost = previous * BigInt(Math.round(priorCost * 100)) + incoming * BigInt(Math.round(unitCost * 100));
  return Number((cost * 2n + total) / (total * 2n)) / 100;
}
