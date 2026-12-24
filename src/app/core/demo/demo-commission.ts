import type { DemoUser } from "./demo-data";
import type { ServiceOrder } from "../services/service-order.service";
import type { FieldErrors } from "./demo-validation";
import { DemoHttpError } from "./demo-http-error";

export type DemoOrder = ServiceOrder & { commissionPercent?: number | null; commissionSnapshotted?: boolean };

export function validateCommission(user: Partial<DemoUser>): FieldErrors {
  const errors: FieldErrors = {};
  const percent = user.commissionPercent;
  if (percent == null) return errors;
  if (percent < 0) errors["commissionPercent"] = "Comissão deve ser maior ou igual a zero";
  else if (percent > 100) errors["commissionPercent"] = "Comissão deve ser menor ou igual a 100";
  else if (!Number.isInteger(Number((percent * 100).toFixed(6)))) errors["commissionPercent"] = "Comissão deve ter no máximo 2 casas decimais";
  return errors;
}

export function commissionFor(user: Partial<DemoUser>): number | null {
  if (user.commissionPercent != null && user.role !== "MECANICO") {
    throw DemoHttpError.badRequest("Comissão é permitida apenas para mecânicos");
  }
  return user.commissionPercent ?? null;
}

export function snapshotCommission(order: DemoOrder, users: DemoUser[]): void {
  order.commissionPercent = users.find(user => user.id === order.responsibleId)?.commissionPercent ?? null;
  order.commissionSnapshotted = true;
}

export function commissionSummary(orders: DemoOrder[], users: readonly DemoUser[], laborCents: (order: ServiceOrder) => number) {
  const percentages = orders.map(order => order.commissionSnapshotted ? order.commissionPercent ?? null :
    users.find(user => user.id === order.responsibleId)?.commissionPercent ?? null);
  const commissionPercent = percentages.length && percentages.every(percent => percent === percentages[0]) ? percentages[0] : null;
  const commissionAmount = percentages.some(percent => percent != null)
    ? orders.reduce((sum, order, index) => sum + Math.round(laborCents(order) * Math.round((percentages[index] ?? 0) * 100) / 10000), 0) / 100
    : null;
  return { commissionPercent, commissionAmount };
}
