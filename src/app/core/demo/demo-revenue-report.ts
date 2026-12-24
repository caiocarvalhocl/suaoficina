import type { ServiceOrder } from "../services/service-order.service";
import { DemoHttpError } from "./demo-http-error";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MALFORMED_DATE_MESSAGE =
  "Não foi possível processar a requisição. Verifique os dados enviados.";

export interface RevenueReportTotals {
  startDate: string;
  endDate: string;
  orderCount: number;
  totalRevenue: number;
  averageTicket: number;
  servicesAmount: number;
  partsAmount: number;
  discountAmount: number;
  costAmount: number;
  marginAmount: number;
  itemsWithUnknownCost: number;
  ordersWithUnknownCost: number;
}

const toCents = (value: number | undefined): number =>
  Math.round((value ?? 0) * 100);

const fromCents = (cents: number): number => cents / 100;

function parseDate(value: string | undefined): Date | null {
  if (value === undefined || value === "") return null;
  const match = ISO_DATE.exec(value);
  if (!match) throw DemoHttpError.badRequest(MALFORMED_DATE_MESSAGE);
  const [year, month, day] = [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
  ];
  const date = new Date(year, month - 1, day);
  if (date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw DemoHttpError.badRequest(MALFORMED_DATE_MESSAGE);
  }
  return date;
}

export function parseRevenuePeriod(
  startDate: string | undefined,
  endDate: string | undefined,
): { start: Date; endExclusive: Date } {
  const start = parseDate(startDate);
  const end = parseDate(endDate);
  if (!start) throw DemoHttpError.badRequest("Data inicial é obrigatória");
  if (!end) throw DemoHttpError.badRequest("Data final é obrigatória");
  if (start > end) {
    throw DemoHttpError.badRequest(
      "A data inicial não pode ser posterior à data final",
    );
  }
  const endExclusive = new Date(
    end.getFullYear(),
    end.getMonth(),
    end.getDate() + 1,
  );
  return { start, endExclusive };
}

const completedBetween = (
  order: ServiceOrder,
  start: Date,
  endExclusive: Date,
): boolean => {
  if (order.status !== "COMPLETED" || !order.completedAt) return false;
  const completedAt = new Date(order.completedAt);
  return completedAt >= start && completedAt < endExclusive;
};

export function buildRevenueReport(
  orders: readonly ServiceOrder[],
  itemUnitCosts: ReadonlyMap<number, number>,
  startDate: string | undefined,
  endDate: string | undefined,
): RevenueReportTotals {
  const { start, endExclusive } = parseRevenuePeriod(startDate, endDate);
  const completed = orders.filter((order) =>
    completedBetween(order, start, endExclusive),
  );

  const sum = (pick: (order: ServiceOrder) => number | undefined): number =>
    completed.reduce((total, order) => total + toCents(pick(order)), 0);

  let costCents = 0;
  let itemsWithUnknownCost = 0;
  let ordersWithUnknownCost = 0;
  for (const order of completed) {
    const unknownBefore = itemsWithUnknownCost;
    for (const item of order.items ?? []) {
      if (item.type !== "PART" || item.productId == null) continue;
      const unitCost =
        item.id === undefined ? undefined : itemUnitCosts.get(item.id);
      if (unitCost === undefined) {
        itemsWithUnknownCost++;
      } else {
        costCents += Math.round(unitCost * item.quantity * 100);
      }
    }
    if (itemsWithUnknownCost > unknownBefore) ordersWithUnknownCost++;
  }

  const totalCents = sum((order) => order.totalAmount);
  const averageCents =
    completed.length === 0 ? 0 : Math.round(totalCents / completed.length);

  return {
    startDate: startDate as string,
    endDate: endDate as string,
    orderCount: completed.length,
    totalRevenue: fromCents(totalCents),
    averageTicket: fromCents(averageCents),
    servicesAmount: fromCents(sum((order) => order.servicesAmount)),
    partsAmount: fromCents(sum((order) => order.partsAmount)),
    discountAmount: fromCents(sum((order) => order.discountAmount)),
    costAmount: fromCents(costCents),
    marginAmount: fromCents(totalCents - costCents),
    itemsWithUnknownCost,
    ordersWithUnknownCost,
  };
}
