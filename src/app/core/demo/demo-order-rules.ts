import type { ServiceOrderStatus } from "../services/service-order.service";
import { canChangeStatus } from "@shared/utils/service-order-transitions.util";
import { DemoHttpError } from "./demo-http-error";

export const SERVICE_ORDER_STATUSES: readonly ServiceOrderStatus[] = [
  "QUOTE",
  "OPEN",
  "IN_PROGRESS",
  "WAITING_PARTS",
  "COMPLETED",
  "CANCELLED",
  "REJECTED",
];

const EDITABLE_STATUSES: readonly ServiceOrderStatus[] = [
  "QUOTE",
  "OPEN",
  "IN_PROGRESS",
];

const DECIDED_BY_DEDICATED_ACTIONS: readonly ServiceOrderStatus[] = [
  "OPEN",
  "REJECTED",
];

export const REJECTION_REASON_MAX_LENGTH = 255;

export function parseStatus(value: unknown): ServiceOrderStatus {
  const text = typeof value === "string" ? value : "";
  if (!text.trim()) {
    throw DemoHttpError.badRequest("Campo 'status' é obrigatório");
  }
  const status = SERVICE_ORDER_STATUSES.find((s) => s === text.toUpperCase());
  if (!status) {
    throw DemoHttpError.badRequest(
      `Status inválido: '${text}'. Valores aceitos: [${SERVICE_ORDER_STATUSES.join(", ")}]`,
    );
  }
  return status;
}

export function assertEditable(status: ServiceOrderStatus): void {
  if (!EDITABLE_STATUSES.includes(status)) {
    throw DemoHttpError.badRequest(
      "Só é possível editar OS com status ORÇAMENTO, ABERTA ou EM ANDAMENTO",
    );
  }
}

export function assertQuote(status: ServiceOrderStatus, action: string): void {
  if (status !== "QUOTE") {
    throw DemoHttpError.badRequest(
      `Só pode ser ${action} uma OS com status ORÇAMENTO`,
    );
  }
}

export function assertTransition(
  current: ServiceOrderStatus,
  target: ServiceOrderStatus,
): void {
  if (current === "COMPLETED") {
    throw DemoHttpError.badRequest("OS já concluída não pode ter o status alterado");
  }
  if (current === "CANCELLED") {
    throw DemoHttpError.badRequest("OS cancelada não pode ter o status alterado");
  }
  if (current === "REJECTED") {
    throw DemoHttpError.badRequest("OS recusada não pode ter o status alterado");
  }
  if (current === "QUOTE" && DECIDED_BY_DEDICATED_ACTIONS.includes(target)) {
    throw DemoHttpError.badRequest(
      "Para aprovar ou recusar o orçamento, use as ações de aprovação e recusa",
    );
  }
  if (!canChangeStatus(current, target)) {
    throw DemoHttpError.badRequest(`Transição inválida: ${current} → ${target}`);
  }
}
