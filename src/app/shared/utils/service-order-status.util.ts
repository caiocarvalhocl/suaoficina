import { ServiceOrderStatus } from "@core/services/service-order.service";
import { Severity } from "@shared/types/Severity";

export const SERVICE_ORDER_STATUS_LABELS: Record<ServiceOrderStatus, string> = {
  QUOTE: "Orçamento",
  OPEN: "Aberta",
  IN_PROGRESS: "Em Andamento",
  WAITING_PARTS: "Aguardando Peças",
  COMPLETED: "Concluída",
  CANCELLED: "Cancelada",
  REJECTED: "Recusada",
};

export const SERVICE_ORDER_STATUS_SEVERITIES: Record<ServiceOrderStatus, Severity> = {
  QUOTE: "secondary",
  OPEN: "info",
  IN_PROGRESS: "warning",
  WAITING_PARTS: "warning",
  COMPLETED: "success",
  CANCELLED: "danger",
  REJECTED: "danger",
};
