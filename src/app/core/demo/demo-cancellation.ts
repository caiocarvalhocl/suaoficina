import type {
  ServiceOrder,
  ServiceOrderCancellationRequest,
  ServiceOrderStatus,
} from "../services/service-order.service";
import { DemoHttpError } from "./demo-http-error";
import type { DemoUser } from "./demo-data";
import type { FieldErrors } from "./demo-validation";

export const CANCELLATION_REASON_MAX_LENGTH = 255;

export const CANCELLATION_REASON_REQUIRED = "Motivo do cancelamento é obrigatório";
export const CANCELLATION_REASON_TOO_LONG =
  "Motivo do cancelamento deve ter no máximo 255 caracteres";
export const DENIAL_REASON_TOO_LONG = "Motivo da negativa deve ter no máximo 255 caracteres";
export const NOT_CANCELLABLE_MESSAGE =
  "Só é possível solicitar o cancelamento de uma OS com status ORÇAMENTO, ABERTA, EM ANDAMENTO ou AGUARDANDO PEÇAS";
export const ALREADY_PENDING_MESSAGE =
  "Já existe uma solicitação de cancelamento pendente para esta OS";
export const NOTHING_PENDING_MESSAGE = "Não há solicitação de cancelamento pendente para esta OS";

export type CancellationClosure = "cancelled" | "completed" | "rejected";

const CLOSURE_REASONS: Record<CancellationClosure, string> = {
  cancelled: "Encerrada automaticamente: a OS foi cancelada",
  completed: "Encerrada automaticamente: a OS foi concluída",
  rejected: "Encerrada automaticamente: o orçamento da OS foi recusado",
};

const CANCELLABLE_STATUSES: readonly ServiceOrderStatus[] = [
  "QUOTE",
  "OPEN",
  "IN_PROGRESS",
  "WAITING_PARTS",
];

export interface CancellationView {
  cancellationRequestPending: boolean;
  cancellationRequestReason: string | null;
  cancellationRequestedByUserName: string | null;
  cancellationRequestedAt: string | null;
}

const textOf = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

export function cancellationReasonOf(body: unknown): string {
  return textOf((body as { reason?: unknown } | null | undefined)?.reason);
}

export function validateCancellationReason(body: unknown): FieldErrors {
  const reason = cancellationReasonOf(body);
  if (!reason) return { reason: CANCELLATION_REASON_REQUIRED };
  if (reason.length > CANCELLATION_REASON_MAX_LENGTH) {
    return { reason: CANCELLATION_REASON_TOO_LONG };
  }
  return {};
}

export function denialReasonOf(body: unknown): string | null {
  return cancellationReasonOf(body) || null;
}

export function validateDenialReason(body: unknown): FieldErrors {
  return cancellationReasonOf(body).length > CANCELLATION_REASON_MAX_LENGTH
    ? { reason: DENIAL_REASON_TOO_LONG }
    : {};
}

export function findPendingRequest(
  requests: readonly ServiceOrderCancellationRequest[],
  orderId: number | undefined,
): ServiceOrderCancellationRequest | undefined {
  return requests.find((r) => r.serviceOrderId === orderId && r.status === "PENDING");
}

export function assertCancellable(status: ServiceOrderStatus | undefined): void {
  if (!status || !CANCELLABLE_STATUSES.includes(status)) {
    throw DemoHttpError.badRequest(NOT_CANCELLABLE_MESSAGE);
  }
}

export function assertNoPendingRequest(
  requests: readonly ServiceOrderCancellationRequest[],
  orderId: number | undefined,
): void {
  if (findPendingRequest(requests, orderId)) {
    throw DemoHttpError.badRequest(ALREADY_PENDING_MESSAGE);
  }
}

export function requirePendingRequest(
  requests: readonly ServiceOrderCancellationRequest[],
  orderId: number | undefined,
): ServiceOrderCancellationRequest {
  const pending = findPendingRequest(requests, orderId);
  if (!pending) throw DemoHttpError.badRequest(NOTHING_PENDING_MESSAGE);
  return pending;
}

export function openRequest(
  id: number,
  order: Pick<ServiceOrder, "id">,
  reason: string,
  user: DemoUser,
  now: string,
): ServiceOrderCancellationRequest {
  return {
    id,
    serviceOrderId: order.id as number,
    reason,
    status: "PENDING",
    requestedByUserId: user.id as number,
    requestedByUserName: user.name,
    requestedAt: now,
    decidedByUserId: null,
    decidedByUserName: null,
    decidedAt: null,
    decisionReason: null,
  };
}

export function decideRequest(
  request: ServiceOrderCancellationRequest,
  status: "APPROVED" | "DENIED",
  user: DemoUser,
  now: string,
  decisionReason: string | null,
): void {
  Object.assign(request, {
    status,
    decidedByUserId: user.id as number,
    decidedByUserName: user.name,
    decidedAt: now,
    decisionReason,
  });
}

export function closePendingRequest(
  requests: readonly ServiceOrderCancellationRequest[],
  orderId: number | undefined,
  closure: CancellationClosure,
  now: string,
): void {
  const pending = findPendingRequest(requests, orderId);
  if (!pending) return;
  Object.assign(pending, {
    status: "DENIED",
    decidedByUserId: null,
    decidedByUserName: null,
    decidedAt: now,
    decisionReason: CLOSURE_REASONS[closure],
  });
}

export function cancellationViewOf(
  requests: readonly ServiceOrderCancellationRequest[],
  orderId: number | undefined,
): CancellationView {
  const pending = findPendingRequest(requests, orderId);
  return {
    cancellationRequestPending: !!pending,
    cancellationRequestReason: pending?.reason ?? null,
    cancellationRequestedByUserName: pending?.requestedByUserName ?? null,
    cancellationRequestedAt: pending?.requestedAt ?? null,
  };
}

export function matchesCancellationFilter(
  requests: readonly ServiceOrderCancellationRequest[],
  orderId: number | undefined,
  filter: string | undefined,
): boolean {
  if (filter !== "true" && filter !== "false") return true;
  return !!findPendingRequest(requests, orderId) === (filter === "true");
}

export function seedCancellationRequests(
  orders: readonly ServiceOrder[],
  mechanics: readonly DemoUser[],
  firstId = 1,
): ServiceOrderCancellationRequest[] {
  const mechanic = mechanics[0];
  if (!mechanic) return [];
  const target = orders.find(
    (order) =>
      order.responsibleId === mechanic.id &&
      !!order.status &&
      CANCELLABLE_STATUSES.includes(order.status) &&
      order.status !== "QUOTE",
  );
  if (!target) return [];
  const requestedAt = new Date(Date.now() - 3_600_000).toISOString();
  return [
    openRequest(firstId, target, "Cliente desistiu do serviço", mechanic, requestedAt),
  ];
}
