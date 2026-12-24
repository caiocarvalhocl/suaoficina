import type { ServiceOrder } from "../services/service-order.service";
import type { DemoDatabase } from "./demo-data";
import { matchesCancellationFilter } from "./demo-cancellation";
import {
  type ParsedSort,
  type SortValue,
  isWithinPeriod,
  parseOptionalId,
  parsePeriod,
  parseSort,
  sortRows,
} from "./demo-list-query";
import { activePaidCents, parsePaymentStatus, summarizePayment } from "./demo-payments";
import { responsibleNameOf } from "./demo-responsible";

export const SERVICE_ORDER_SORT_FIELDS = [
  "id",
  "createdAt",
  "completedAt",
  "expectedDeliveryAt",
  "status",
  "totalAmount",
  "client.name",
  "vehicle.licensePlate",
  "vehicle.model",
  "responsible.name",
] as const;

const DEFAULT_SORT: ParsedSort = { field: "createdAt", descending: true };

type OrderListSource = Pick<
  DemoDatabase,
  "orders" | "payments" | "cancellationRequests" | "users"
>;

export function listServiceOrders(
  db: OrderListSource,
  params: Record<string, string | undefined>,
): ServiceOrder[] {
  const term = (params["search"] ?? "").trim().toLowerCase();
  const status = params["status"];
  const responsibleId = params["responsibleId"];
  const paymentStatus = parsePaymentStatus(params["paymentStatus"]);
  const clientId = parseOptionalId(params["clientId"]);
  const vehicleId = parseOptionalId(params["vehicleId"]);
  const productId = parseOptionalId(params["productId"]);
  const created = parsePeriod(params["createdFrom"], params["createdTo"], "abertura");
  const completed = parsePeriod(params["completedFrom"], params["completedTo"], "conclusão");
  const expected = parsePeriod(params["expectedFrom"], params["expectedTo"], "entrega prevista");
  parseSort(params["sort"], SERVICE_ORDER_SORT_FIELDS, DEFAULT_SORT);
  const paid = activePaidCents(db.payments);

  const filtered = db.orders
    .filter((o) => !status || o.status === status)
    .filter((o) => !responsibleId || String(o.responsibleId) === responsibleId)
    .filter((o) => matchesCancellationFilter(db.cancellationRequests, o.id, params["cancellationRequested"]))
    .filter((o) => !paymentStatus || summarizePayment(o, paid).paymentStatus === paymentStatus)
    .filter((o) => clientId === null || o.clientId === clientId)
    .filter((o) => vehicleId === null || o.vehicleId === vehicleId)
    .filter(
      (o) => productId === null || (o.items ?? []).some((item) => item.productId === productId),
    )
    .filter((o) => isWithinPeriod(created, o.createdAt))
    .filter((o) => isWithinPeriod(completed, o.status === "COMPLETED" ? o.completedAt : null))
    .filter((o) => isWithinPeriod(expected, o.expectedDeliveryAt))
    .filter(
      (o) =>
        !term ||
        [String(o.id), o.clientName, o.vehiclePlate, o.vehicleModel].some((f) =>
          (f ?? "").toLowerCase().includes(term),
        ),
    );

  return sortServiceOrders(db, filtered, params["sort"]);
}

export function sortServiceOrders(
  db: Pick<DemoDatabase, "users">,
  orders: readonly ServiceOrder[],
  sortParam: string | undefined,
): ServiceOrder[] {
  const sort = parseSort(sortParam, SERVICE_ORDER_SORT_FIELDS, DEFAULT_SORT);
  const accessors: Record<string, (order: ServiceOrder) => SortValue> = {
    id: (o) => o.id,
    createdAt: (o) => (o.createdAt ? Date.parse(o.createdAt) : null),
    completedAt: (o) => (o.completedAt ? Date.parse(o.completedAt) : null),
    expectedDeliveryAt: (o) => (o.expectedDeliveryAt ? Date.parse(o.expectedDeliveryAt) : null),
    status: (o) => o.status,
    totalAmount: (o) => o.totalAmount,
    "client.name": (o) => o.clientName,
    "vehicle.licensePlate": (o) => o.vehiclePlate,
    "vehicle.model": (o) => o.vehicleModel,
    "responsible.name": (o) => responsibleNameOf(db.users, o),
  };
  return sortRows(orders, sort, accessors);
}
