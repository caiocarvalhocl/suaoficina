import type { Client } from "../services/client.service";
import type { ServiceOrder } from "../services/service-order.service";
import type {
  RevisionCriterion,
  Vehicle,
  VehicleRevision,
} from "../services/vehicle.service";

const FALLBACK_KM_INTERVAL = 1000;
const MONTHS_INTERVAL = 6;
const KM_INTERVAL = 3000;
const KM_PAST_INTERVAL = 3500;

interface LastService {
  order: ServiceOrder;
  completedAt: Date;
}

interface RevisionContext {
  clients: readonly Client[];
  vehicles: readonly Vehicle[];
  orders: readonly ServiceOrder[];
}

export function monthsBetween(from: Date, to: Date): number {
  const months =
    (to.getFullYear() - from.getFullYear()) * 12 +
    (to.getMonth() - from.getMonth());
  return to.getDate() < from.getDate() ? months - 1 : months;
}

const pad = (value: number): string => String(value).padStart(2, "0");

const isoDay = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const isNewer = (candidate: LastService, current: LastService): boolean =>
  candidate.completedAt.getTime() !== current.completedAt.getTime()
    ? candidate.completedAt.getTime() > current.completedAt.getTime()
    : (candidate.order.id ?? 0) > (current.order.id ?? 0);

function lastServices(orders: readonly ServiceOrder[]): Map<number, LastService> {
  const last = new Map<number, LastService>();
  for (const order of orders) {
    if (order.status !== "COMPLETED" || !order.completedAt) continue;
    const candidate = { order, completedAt: new Date(order.completedAt) };
    const current = last.get(order.vehicleId);
    if (!current || isNewer(candidate, current)) {
      last.set(order.vehicleId, candidate);
    }
  }
  return last;
}

const kilometersSince = (
  vehicle: Vehicle,
  order: ServiceOrder,
): number | null =>
  vehicle.currentMileage == null || order.entryMileage == null
    ? null
    : vehicle.currentMileage - order.entryMileage;

function triggeredCriteria(
  vehicle: Vehicle,
  months: number,
  km: number | null,
): RevisionCriterion[] {
  const criteria: RevisionCriterion[] = [];
  const { revisionIntervalMonths, revisionIntervalKm } = vehicle;
  if (revisionIntervalMonths != null && months >= revisionIntervalMonths) {
    criteria.push("MONTHS");
  }
  if (revisionIntervalKm != null && km != null && km >= revisionIntervalKm) {
    criteria.push("KM");
  }
  return criteria;
}

export function findVehiclesDueForRevision(
  { clients, vehicles, orders }: RevisionContext,
  today: Date,
): VehicleRevision[] {
  const last = lastServices(orders);
  const due: { revision: VehicleRevision; completedAt: Date }[] = [];

  for (const vehicle of vehicles) {
    const service = last.get(vehicle.id as number);
    const client = clients.find((c) => c.id === vehicle.clientId);
    if (!service || !vehicle.active || !client?.active) continue;

    const months = monthsBetween(service.completedAt, today);
    const km = kilometersSince(vehicle, service.order);
    const triggeredBy = triggeredCriteria(vehicle, months, km);
    if (triggeredBy.length === 0) continue;

    due.push({
      completedAt: service.completedAt,
      revision: {
        clientId: client.id as number,
        clientName: client.name,
        clientPhone: client.phone ?? null,
        vehicleId: vehicle.id as number,
        licensePlate: vehicle.licensePlate,
        brand: vehicle.brand,
        model: vehicle.model,
        lastServiceOrderId: service.order.id as number,
        lastServiceDate: isoDay(service.completedAt),
        lastServiceMileage: service.order.entryMileage ?? null,
        currentMileage: vehicle.currentMileage ?? null,
        revisionIntervalMonths: vehicle.revisionIntervalMonths ?? null,
        revisionIntervalKm: vehicle.revisionIntervalKm ?? null,
        monthsSinceLastService: months,
        kmSinceLastService: km,
        triggeredBy,
      },
    });
  }

  return due
    .sort(
      (a, b) =>
        a.completedAt.getTime() - b.completedAt.getTime() ||
        a.revision.vehicleId - b.revision.vehicleId,
    )
    .map((entry) => entry.revision);
}

export function seedRevisionIntervals(
  vehicles: Vehicle[],
  orders: readonly ServiceOrder[],
): void {
  const last = lastServices(orders);
  for (const vehicle of vehicles) {
    const id = vehicle.id as number;
    if (id % 3 === 1) vehicle.revisionIntervalMonths = MONTHS_INTERVAL;
    if (id % 4 === 2) vehicle.revisionIntervalKm = KM_INTERVAL;
    const entryMileage = last.get(id)?.order.entryMileage;
    if (id % 8 === 2 && entryMileage != null) {
      vehicle.currentMileage = entryMileage + KM_PAST_INTERVAL;
    }
  }
}

export function ensureRevisionDue(
  context: RevisionContext,
  today: Date,
): void {
  if (findVehiclesDueForRevision(context, today).length > 0) return;

  const last = lastServices(context.orders);
  const [oldest] = context.vehicles
    .filter(
      (v) =>
        v.active &&
        last.has(v.id as number) &&
        context.clients.find((c) => c.id === v.clientId)?.active,
    )
    .sort(
      (a, b) =>
        (last.get(a.id as number) as LastService).completedAt.getTime() -
        (last.get(b.id as number) as LastService).completedAt.getTime(),
    );
  if (!oldest) return;

  const { order, completedAt } = last.get(oldest.id as number) as LastService;
  const months = monthsBetween(completedAt, today);
  if (months >= 1) {
    oldest.revisionIntervalMonths = months;
    return;
  }
  oldest.revisionIntervalKm = FALLBACK_KM_INTERVAL;
  oldest.currentMileage = (order.entryMileage ?? 0) + FALLBACK_KM_INTERVAL;
}
