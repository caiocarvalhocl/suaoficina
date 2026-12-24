import type {
  Payment,
  PaymentMethod,
  PaymentStatus,
} from "../services/payment.service";
import type {
  ItemCostStatus,
  ServiceOrder,
  ServiceOrderItem,
} from "../services/service-order.service";
import type { User } from "../services/user.service";
import { DemoHttpError } from "./demo-http-error";
import type { FieldErrors, ValidationBody } from "./demo-validation";

export const MALFORMED_BODY_MESSAGE =
  "Não foi possível processar a requisição. Verifique os dados enviados.";
export const REVERSAL_REASON_MAX_LENGTH = 255;
export const PAYMENT_NOT_COMPLETED_MESSAGE =
  "Só é possível registrar pagamento em OS aprovada ou concluída";
export const PAYMENT_ALREADY_REVERSED_MESSAGE = "Pagamento já estornado";

const PAYMENT_METHODS: readonly PaymentMethod[] = ["CASH", "PIX", "CARD", "CREDIT_CARD", "DEBIT_CARD"];
const PAYMENT_STATUSES: readonly PaymentStatus[] = ["UNPAID", "PARTIAL", "PAID"];
const MAX_INTEGER_DIGITS = 8;
const DAY = 86_400_000;
const HOUR = 3_600_000;

export interface PaymentSummary {
  paymentStatus: PaymentStatus | null;
  paidAmount: number | null;
  remainingAmount: number | null;
}

export interface ValidPaymentRequest {
  amount: number;
  method: PaymentMethod;
  paidAt: string | null;
}

export const toCents = (value: number | null | undefined): number =>
  Math.round((value ?? 0) * 100);

export const fromCents = (cents: number): number => cents / 100;

export function acceptsPayments(order: ServiceOrder): boolean {
  return order.status === "COMPLETED" || (order.approvedAt != null &&
    ["OPEN", "IN_PROGRESS", "WAITING_PARTS"].includes(order.status ?? ""));
}

export function payableCents(order: ServiceOrder): number {
  const pending = (order.items ?? []).filter(item => item.pendingApproval);
  const total = toCents(order.totalAmount);
  if (!pending.length) return total;
  const approved = Math.max(0, total - pending.reduce((sum, item) => sum + toCents(item.totalPrice), 0));
  return Math.min(approved, toCents(order.approvedTotal ?? fromCents(approved)));
}

export function activePaidCents(
  payments: readonly Payment[],
): Map<number, number> {
  const paid = new Map<number, number>();
  for (const payment of payments) {
    if (payment.reversed) continue;
    paid.set(
      payment.serviceOrderId,
      (paid.get(payment.serviceOrderId) ?? 0) + toCents(payment.amount),
    );
  }
  return paid;
}

export function remainingCents(
  order: ServiceOrder,
  paid: ReadonlyMap<number, number>,
): number {
  return payableCents(order) - (paid.get(order.id as number) ?? 0);
}

function statusOf(totalCents: number, paidCents: number): PaymentStatus {
  if (paidCents >= totalCents) return "PAID";
  return paidCents === 0 ? "UNPAID" : "PARTIAL";
}

export function summarizePayment(
  order: ServiceOrder,
  paid: ReadonlyMap<number, number>,
): PaymentSummary {
  if (!acceptsPayments(order)) {
    return { paymentStatus: null, paidAmount: null, remainingAmount: null };
  }
  const paidCents = paid.get(order.id as number) ?? 0;
  return {
    paymentStatus: statusOf(payableCents(order), paidCents),
    paidAmount: fromCents(paidCents),
    remainingAmount: fromCents(remainingCents(order, paid)),
  };
}

export function parsePaymentStatus(value: string | undefined): PaymentStatus | null {
  if (value === undefined || value === "") return null;
  const status = PAYMENT_STATUSES.find((s) => s === value);
  if (!status) throw DemoHttpError.badRequest(MALFORMED_BODY_MESSAGE);
  return status;
}

const isMissing = (value: unknown): boolean =>
  value === null || value === undefined;

const hasAtMostTwoDecimals = (amount: number): boolean =>
  Number.isInteger(Number((amount * 100).toFixed(6)));

const hasAtMostEightIntegerDigits = (amount: number): boolean =>
  Math.trunc(Math.abs(amount)).toString().length <= MAX_INTEGER_DIGITS;

function amountError(amount: unknown): string | null {
  if (isMissing(amount)) return "Valor é obrigatório";
  if (typeof amount !== "number" || !Number.isFinite(amount)) {
    throw DemoHttpError.badRequest(MALFORMED_BODY_MESSAGE);
  }
  if (amount < 0.01) return "Valor deve ser maior que zero";
  if (!hasAtMostTwoDecimals(amount) || !hasAtMostEightIntegerDigits(amount)) {
    return "Valor deve ter no máximo 2 casas decimais";
  }
  return null;
}

function methodError(method: unknown): string | null {
  if (isMissing(method)) return "Forma de pagamento é obrigatória";
  if (!PAYMENT_METHODS.some((m) => m === method)) {
    throw DemoHttpError.badRequest(MALFORMED_BODY_MESSAGE);
  }
  return null;
}

function paidAtError(paidAt: unknown, now: Date): string | null {
  if (isMissing(paidAt)) return null;
  const time = typeof paidAt === "string" ? Date.parse(paidAt) : Number.NaN;
  if (Number.isNaN(time)) throw DemoHttpError.badRequest(MALFORMED_BODY_MESSAGE);
  return time > now.getTime() ? "A data do pagamento não pode ser futura" : null;
}

export function validatePaymentRequest(
  body: ValidationBody,
  now: Date,
): { errors: FieldErrors; request: ValidPaymentRequest } {
  const errors: FieldErrors = {};
  const failures: [string, string | null][] = [
    ["amount", amountError(body?.["amount"])],
    ["method", methodError(body?.["method"])],
    ["paidAt", paidAtError(body?.["paidAt"], now)],
  ];
  failures.forEach(([field, message]) => {
    if (message) errors[field] = message;
  });
  return {
    errors,
    request: {
      amount: body?.["amount"] as number,
      method: body?.["method"] as PaymentMethod,
      paidAt: (body?.["paidAt"] as string | null | undefined) ?? null,
    },
  };
}

export function validateReversal(body: ValidationBody): {
  errors: FieldErrors;
  reason: string;
} {
  const raw = body?.["reason"];
  if (!isMissing(raw) && typeof raw !== "string") {
    throw DemoHttpError.badRequest(MALFORMED_BODY_MESSAGE);
  }
  const reason = typeof raw === "string" ? raw.trim() : "";
  const errors: FieldErrors = {};
  if (reason === "") errors["reason"] = "Motivo do estorno é obrigatório";
  else if (reason.length > REVERSAL_REASON_MAX_LENGTH) {
    errors["reason"] = "Motivo do estorno deve ter no máximo 255 caracteres";
  }
  return { errors, reason };
}

export function excessPaymentMessage(
  amount: number,
  remainingInCents: number,
): string {
  return `Pagamento (R$ ${amount}) não pode ser maior que o valor restante da OS (R$ ${fromCents(remainingInCents).toFixed(2)})`;
}

export function itemCostStatus(
  item: ServiceOrderItem,
  unitCosts: ReadonlyMap<number, number>,
): ItemCostStatus {
  if (item.type !== "PART" || item.productId == null) return "NOT_APPLICABLE";
  return item.id !== undefined && unitCosts.has(item.id) ? "KNOWN" : "UNKNOWN";
}

function presentItem(
  item: ServiceOrderItem,
  unitCosts: ReadonlyMap<number, number>,
  includeCost: boolean,
): ServiceOrderItem {
  if (!includeCost) {
    return { ...item, unitCost: null, totalCost: null, costStatus: null };
  }
  const unitCost = item.id === undefined ? undefined : unitCosts.get(item.id);
  return {
    ...item,
    unitCost: unitCost ?? null,
    totalCost:
      unitCost === undefined ? null : fromCents(toCents(unitCost) * item.quantity),
    costStatus: itemCostStatus(item, unitCosts),
  };
}

export function presentOrder(
  order: ServiceOrder,
  paid: ReadonlyMap<number, number>,
  unitCosts: ReadonlyMap<number, number>,
  includeCost: boolean,
): ServiceOrder {
  const items = (order.items ?? []).map((item) =>
    ({ ...presentItem(item, unitCosts, includeCost), pendingApproval: !!item.pendingApproval }),
  );
  const knownCostCents = items.reduce(
    (sum, item) => sum + toCents(item.totalCost),
    0,
  );
  return {
    ...order,
    ...summarizePayment(order, paid),
    hasPendingAddendum: items.some(item => item.pendingApproval),
    pendingAddendumTotal: fromCents(items.filter(item => item.pendingApproval).reduce((sum, item) => sum + toCents(item.totalPrice), 0)),
    costAmount: includeCost ? fromCents(knownCostCents) : null,
    marginAmount: includeCost
      ? fromCents(toCents(order.totalAmount) - knownCostCents)
      : null,
    unknownCostItems: includeCost
      ? items.filter((item) => item.costStatus === "UNKNOWN").length
      : null,
    items,
  };
}

const isPage = (body: unknown): body is { content: ServiceOrder[] } =>
  typeof body === "object" &&
  body !== null &&
  Array.isArray((body as { content?: unknown }).content);

const isOrder = (body: unknown): body is ServiceOrder =>
  typeof body === "object" &&
  body !== null &&
  "clientId" in body &&
  "vehicleId" in body;

export function presentBody(
  body: unknown,
  present: (order: ServiceOrder) => ServiceOrder,
): unknown {
  if (isPage(body)) return { ...body, content: body.content.map(present) };
  if (isOrder(body)) return present(body);
  return body;
}

const METHOD_ROTATION: readonly PaymentMethod[] = ["PIX", "CARD", "CASH"];

type SeedRule = { paid: number; partial: number };

const seedRuleFor = (ageInDays: number): SeedRule => {
  if (ageInDays > 45) return { paid: 17, partial: 19 };
  if (ageInDays > 7) return { paid: 10, partial: 14 };
  return { paid: 4, partial: 8 };
};

export function seedPayments(
  orders: readonly ServiceOrder[],
  users: readonly User[],
  now: number = Date.now(),
): Payment[] {
  const payments: Payment[] = [];
  const cappedIso = (time: number): string => new Date(Math.min(time, now)).toISOString();

  const add = (
    order: ServiceOrder,
    amountInCents: number,
    index: number,
    reverse: boolean,
  ): void => {
    const user = users[(order.id as number) % users.length];
    const paidAt = Date.parse(order.completedAt as string) + (index + 1) * HOUR;
    payments.push({
      id: payments.length + 1,
      serviceOrderId: order.id as number,
      amount: fromCents(amountInCents),
      method: METHOD_ROTATION[((order.id as number) + index) % METHOD_ROTATION.length],
      paidAt: cappedIso(paidAt),
      userId: user.id as number,
      userName: user.name,
      createdAt: cappedIso(paidAt),
      reversed: reverse,
      reversalRequestPending: false,
      reversedAt: reverse ? cappedIso(paidAt + HOUR) : null,
      reversedByUserId: reverse ? user.id as number : null,
      reversedByUserName: reverse ? user.name : null,
      reversalReason: reverse ? "Valor digitado incorretamente" : null,
    });
  };

  for (const order of orders) {
    const total = toCents(order.totalAmount);
    if (order.status !== "COMPLETED" || !order.completedAt || total <= 0) continue;

    const ageInDays = (now - Date.parse(order.completedAt)) / DAY;
    const bucket = ((order.id as number) * 7) % 20;
    const rule = seedRuleFor(ageInDays);

    if (bucket >= rule.partial) continue;
    if (bucket >= rule.paid) {
      add(order, Math.max(Math.floor(total / 2), 1), 0, false);
      continue;
    }
    let first = 0;
    if ((order.id as number) % 31 === 0) add(order, total, first++, true);
    if ((order.id as number) % 5 === 0 && total >= 2) {
      const firstPart = Math.floor(total * 0.6);
      add(order, firstPart, first++, false);
      add(order, total - firstPart, first, false);
    } else {
      add(order, total, first, false);
    }
  }
  return payments;
}
