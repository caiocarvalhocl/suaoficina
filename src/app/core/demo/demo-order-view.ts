import type { DemoDatabase } from "./demo-data";
import { cancellationViewOf } from "./demo-cancellation";
import { responsibleNameOf } from "./demo-responsible";

type OrderViewSource = Pick<DemoDatabase, "users" | "cancellationRequests">;

type OrderLike = Record<string, unknown>;

const isOrder = (value: unknown): value is OrderLike =>
  !!value &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  "clientId" in value &&
  "vehicleId" in value &&
  "status" in value;

const presentOrder = (db: OrderViewSource, order: OrderLike): OrderLike => {
  const responsibleId = (order["responsibleId"] as number | null | undefined) ?? null;
  const publicFields = { ...order };
  delete publicFields["commissionPercent"];
  delete publicFields["commissionSnapshotted"];
  return {
    reportedProblem: null,
    fuelLevel: null,
    accessories: null,
    expectedDeliveryAt: null,
    warrantyDays: null,
    warrantyTerms: null,
    ...publicFields,
    completionNotifiedAt: order["completionNotifiedAt"] ?? null,
    responsibleId,
    responsibleName: responsibleNameOf(db.users, { responsibleId }),
    ...cancellationViewOf(db.cancellationRequests, order["id"] as number | undefined),
  };
};

export function presentOrders(db: OrderViewSource, body: unknown): unknown {
  if (isOrder(body)) return presentOrder(db, body);
  if (body && typeof body === "object" && Array.isArray((body as OrderLike)["content"])) {
    const page = body as OrderLike & { content: unknown[] };
    return {
      ...page,
      content: page.content.map((entry) => (isOrder(entry) ? presentOrder(db, entry) : entry)),
    };
  }
  return body;
}
