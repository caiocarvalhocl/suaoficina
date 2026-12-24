import type { ServiceOrder, ServiceOrderStatus } from "../services/service-order.service";
import { DemoHttpError } from "./demo-http-error";
import type { DemoUser } from "./demo-data";

export const FORBIDDEN_MESSAGE = "Você não tem permissão para acessar este recurso";

const STAFF_ONLY_WRITES = ["clients", "vehicles", "categories", "products"];

const isStaff = (user: DemoUser): boolean => user.role !== "MECANICO";

export function assertStaff(user: DemoUser): void {
  if (!isStaff(user)) throw DemoHttpError.forbidden(FORBIDDEN_MESSAGE);
}

export function assertAdmin(user: DemoUser): void {
  if (user.role !== "ADMIN") throw DemoHttpError.forbidden(FORBIDDEN_MESSAGE);
}

export const NOT_RESPONSIBLE_MESSAGE = "Apenas o mecânico responsável pode alterar esta OS";

export const MECHANIC_CANNOT_CANCEL_MESSAGE =
  "O mecânico não pode cancelar a OS diretamente; solicite o cancelamento informando o motivo";

export function assertCanChangeOrder(
  user: DemoUser,
  order: Pick<ServiceOrder, "responsibleId">,
): void {
  if (user.role !== "MECANICO") return;
  if (order.responsibleId == null || order.responsibleId !== user.id) {
    throw DemoHttpError.forbidden(NOT_RESPONSIBLE_MESSAGE);
  }
}

export function assertMechanicDoesNotCancel(
  user: DemoUser,
  target: ServiceOrderStatus,
): void {
  if (user.role === "MECANICO" && target === "CANCELLED") {
    throw DemoHttpError.forbidden(MECHANIC_CANNOT_CANCEL_MESSAGE);
  }
}

const isOwnProfile = (rest: string[]): boolean => rest[0] === "me";

const isMechanicLookup = (method: string, rest: string[]): boolean =>
  method === "GET" && rest[0] === "mechanics" && rest.length === 1;

export function authorizeRequest(
  user: DemoUser,
  method: string,
  resource: string | undefined,
  rest: string[],
): void {
  if (resource === "clients" ||
      (resource === "vehicles" && rest[0] === "client") ||
      (resource === "service-orders" && rest[1] === "payments" && method === "GET")) {
    assertStaff(user);
  }
  if (resource === "users") {
    if (isOwnProfile(rest) || isMechanicLookup(method, rest)) return;
    assertAdmin(user);
    return;
  }
  if (resource && STAFF_ONLY_WRITES.includes(resource) && method !== "GET") {
    assertStaff(user);
  }
}

const withoutCost = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(withoutCost);
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record["content"])) {
      return { ...record, content: record["content"].map(withoutCost) };
    }
    if ("salePrice" in record) return { ...record, costPrice: undefined };
    if ("previousQuantity" in record) return { ...record, supplierId: null, supplierName: null, unitCost: null, invoiceNumber: null, costPriceBefore: null, costPriceAfter: null };
  }
  return value;
};

export function presentProductsTo(user: DemoUser, body: unknown): unknown {
  return user.role === "MECANICO" ? withoutCost(body) : body;
}
