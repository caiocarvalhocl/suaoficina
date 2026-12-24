import { ServiceOrderStatus } from "@core/services/service-order.service";

export const STATUS_TRANSITIONS: Record<ServiceOrderStatus, readonly ServiceOrderStatus[]> = {
  QUOTE: ["CANCELLED"],
  OPEN: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["WAITING_PARTS", "COMPLETED", "CANCELLED"],
  WAITING_PARTS: ["IN_PROGRESS", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
  REJECTED: [],
};

export function canChangeStatus(current: ServiceOrderStatus | undefined, target: ServiceOrderStatus): boolean {
  return current !== undefined && STATUS_TRANSITIONS[current].includes(target);
}
