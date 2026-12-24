import type { ServiceCatalogItem } from "../services/service-catalog.service";
import type { ServiceOrderItem } from "../services/service-order.service";
import type { DemoUser } from "./demo-data";
import { DemoHttpError } from "./demo-http-error";
import { MALFORMED_PARAMETER_MESSAGE } from "./demo-list-query";
import type { FieldErrors } from "./demo-validation";

export function validateCatalog(body: ServiceCatalogItem): FieldErrors {
  const errors: FieldErrors = {};
  if (!body.name?.trim()) errors["name"] = "Nome é obrigatório";
  else if (body.name.length > 120) errors["name"] = "Nome deve ter no máximo 120 caracteres";
  if ((body.description?.length ?? 0) > 255) errors["description"] = "Descrição deve ter no máximo 255 caracteres";
  if (body.defaultPrice == null) errors["defaultPrice"] = "Preço padrão é obrigatório";
  else if (body.defaultPrice < 0.01) errors["defaultPrice"] = "Preço padrão deve ser maior que zero";
  else if (body.defaultPrice >= 100000000 || !Number.isInteger(Number((body.defaultPrice * 100).toFixed(6)))) {
    errors["defaultPrice"] = "Valor deve ter no máximo 2 casas decimais";
  }
  return errors;
}

export function resolveCatalogItem(request: ServiceOrderItem, catalog: ServiceCatalogItem[], user: DemoUser): ServiceOrderItem {
  if (request.serviceCatalogId == null) {
    if (!request.description?.trim()) throw DemoHttpError.badRequest("Descrição é obrigatória");
    if (request.unitPrice == null) throw DemoHttpError.badRequest("Preço unitário é obrigatório");
    return request;
  }
  if (request.type !== "SERVICE") throw DemoHttpError.badRequest("Serviço do catálogo só vale para itens de serviço");
  const item = catalog.find(entry => entry.id === request.serviceCatalogId);
  if (!item) throw DemoHttpError.notFound(`Serviço do catálogo não encontrado com id: ${request.serviceCatalogId}`);
  if (!item.active) throw DemoHttpError.badRequest("Serviço do catálogo inativo");
  if (user.role === "MECANICO" && request.unitPrice != null && request.unitPrice !== item.defaultPrice) {
    throw DemoHttpError.forbidden("O preço de serviços do catálogo não pode ser alterado pelo mecânico");
  }
  return { ...request, description: request.description?.trim() ? request.description : item.name, unitPrice: request.unitPrice ?? item.defaultPrice };
}

export function validateOrderItem(request: ServiceOrderItem): FieldErrors {
  const errors: FieldErrors = {};
  if (request.type == null) errors["type"] = "Tipo é obrigatório";
  else if (!["PART", "SERVICE"].includes(request.type)) throw DemoHttpError.badRequest(MALFORMED_PARAMETER_MESSAGE);
  if ((request.description?.length ?? 0) > 255) errors["description"] = "Descrição deve ter no máximo 255 caracteres";
  if (request.quantity != null && request.quantity < 1) errors["quantity"] = "Quantidade deve ser no mínimo 1";
  else if (request.quantity != null && request.quantity > 1000000) errors["quantity"] = "Quantidade deve ser no máximo 1.000.000";
  if (request.unitPrice != null && request.unitPrice < 0.01) errors["unitPrice"] = "Preço unitário deve ser maior que zero";
  else if (request.unitPrice != null && (request.unitPrice >= 100000000 || !Number.isInteger(Number((request.unitPrice * 100).toFixed(6))))) {
    errors["unitPrice"] = "Valor deve ter no máximo 2 casas decimais";
  }
  return errors;
}
