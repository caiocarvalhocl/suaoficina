import type { NewPaymentMethod, PaymentMethod, PaymentStatus } from "@core/services/payment.service";
import type { ServiceOrder } from "@core/services/service-order.service";
import { Severity } from "@shared/types/Severity";

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  UNPAID: "Não paga",
  PARTIAL: "Parcial",
  PAID: "Paga",
};

export const PAYMENT_STATUS_SEVERITIES: Record<PaymentStatus, Severity> = {
  UNPAID: "danger",
  PARTIAL: "warning",
  PAID: "success",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Dinheiro",
  PIX: "Pix",
  CARD: "Cartão",
  CREDIT_CARD: "Cartão de crédito",
  DEBIT_CARD: "Cartão de débito",
};

export const PAYMENT_METHOD_OPTIONS: { label: string; value: NewPaymentMethod }[] = [
  { label: PAYMENT_METHOD_LABELS.CASH, value: "CASH" },
  { label: PAYMENT_METHOD_LABELS.PIX, value: "PIX" },
  { label: PAYMENT_METHOD_LABELS.CREDIT_CARD, value: "CREDIT_CARD" },
  { label: PAYMENT_METHOD_LABELS.DEBIT_CARD, value: "DEBIT_CARD" },
];

export const PAYMENT_STATUS_FILTER_OPTIONS: {
  label: string;
  value: PaymentStatus | null;
}[] = [
  { label: "Todos os pagamentos", value: null },
  { label: "Não pagas", value: "UNPAID" },
  { label: "Parcialmente pagas", value: "PARTIAL" },
  { label: "Pagas", value: "PAID" },
];

export function acceptsPayments(order: ServiceOrder): boolean {
  return order.status === "COMPLETED" || (!!order.approvedAt && (order.status === "OPEN" || order.status === "IN_PROGRESS" || order.status === "WAITING_PARTS"));
}
