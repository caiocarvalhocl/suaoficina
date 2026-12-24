import type { ServiceOrder, ServiceOrderRequest } from "../services/service-order.service";
import { DemoHttpError } from "./demo-http-error";
import { MALFORMED_PARAMETER_MESSAGE } from "./demo-list-query";
import type { FieldErrors } from "./demo-validation";
import { assertEditable } from "./demo-order-rules";

export function validateChecklist(body: Partial<ServiceOrderRequest>): FieldErrors {
  const errors: FieldErrors = {};
  if ((body.reportedProblem?.length ?? 0) > 1000) errors["reportedProblem"] = "Defeito relatado deve ter no máximo 1000 caracteres";
  if ((body.accessories?.length ?? 0) > 255) errors["accessories"] = "Acessórios devem ter no máximo 255 caracteres";
  if ((body.warrantyTerms?.length ?? 0) > 1000) errors["warrantyTerms"] = "Termos de garantia devem ter no máximo 1000 caracteres";
  if (body.warrantyDays != null && body.warrantyDays < 0) errors["warrantyDays"] = "Garantia deve ter no mínimo 0 dias";
  if (body.warrantyDays != null && body.warrantyDays > 3650) errors["warrantyDays"] = "Garantia deve ter no máximo 3650 dias";
  if (body.fuelLevel != null && !["EMPTY", "QUARTER", "HALF", "THREE_QUARTERS", "FULL"].includes(body.fuelLevel)) {
    throw DemoHttpError.badRequest(MALFORMED_PARAMETER_MESSAGE);
  }
  if (body.expectedDeliveryAt != null && !Number.isFinite(Date.parse(body.expectedDeliveryAt))) {
    throw DemoHttpError.badRequest(MALFORMED_PARAMETER_MESSAGE);
  }
  return errors;
}

export function checklist(body: Partial<ServiceOrderRequest>) {
  return {
    reportedProblem: body.reportedProblem ?? null,
    fuelLevel: body.fuelLevel ?? null,
    accessories: body.accessories ?? null,
    expectedDeliveryAt: body.expectedDeliveryAt ?? null,
    warrantyDays: body.warrantyDays ?? null,
    warrantyTerms: body.warrantyTerms ?? null,
  };
}

export function updateMechanicChecklist(order: ServiceOrder, body: Partial<ServiceOrderRequest>): void {
  const fields = ["clientId", "vehicleId", "responsibleId", "entryMileage", "notes", "accessories", "expectedDeliveryAt", "warrantyDays", "warrantyTerms"] as const;
  if (fields.some(field => (body[field] ?? null) !== (order[field] ?? null)) ||
    (body.discountAmount ?? 0) !== (order.discountAmount ?? 0) || body.items?.length) {
    throw DemoHttpError.forbidden("O mecânico só pode editar o defeito relatado e o nível de combustível");
  }
  assertEditable(order.status ?? "OPEN");
  order.reportedProblem = body.reportedProblem ?? null;
  order.fuelLevel = body.fuelLevel ?? null;
}
