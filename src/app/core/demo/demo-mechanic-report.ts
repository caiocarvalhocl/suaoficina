import type { ServiceOrder } from "../services/service-order.service";
import type { MechanicReport, MechanicReportRow, MechanicTotals } from "../services/report.service";
import type { DemoUser } from "./demo-data";
import { parseRevenuePeriod } from "./demo-revenue-report";
import { commissionSummary } from "./demo-commission";

const cents = (amount: number | undefined): number => Math.round((amount ?? 0) * 100);

function laborCents(order: ServiceOrder): number {
  const services = cents(order.servicesAmount);
  const subtotal = services + cents(order.partsAmount);
  return subtotal ? Math.round(cents(order.totalAmount) * services / subtotal) : 0;
}

function totals(orders: ServiceOrder[]): MechanicTotals {
  const labor = orders.reduce((sum, order) => sum + laborCents(order), 0);
  const revenue = orders.reduce((sum, order) => sum + cents(order.totalAmount), 0);
  const approved = orders.filter(order => order.approvedAt != null);
  const hours = approved.reduce((total, order) => total + (Date.parse(order.completedAt ?? "") - Date.parse(order.approvedAt ?? "")) / 3600000, 0);
  return {
    completedOrders: orders.length,
    laborRevenue: labor / 100,
    partsRevenue: (revenue - labor) / 100,
    totalRevenue: revenue / 100,
    averageCompletionHours: approved.length ? Math.round(hours / approved.length * 10) / 10 : null,
  };
}

function hideRevenue<T extends MechanicTotals>(row: T): T {
  return { ...row, laborRevenue: null, partsRevenue: null, totalRevenue: null };
}

export function buildMechanicReport(orders: readonly ServiceOrder[], user: DemoUser, from: string | undefined, to: string | undefined, users: readonly DemoUser[] = []): MechanicReport {
  const { start, endExclusive } = parseRevenuePeriod(from, to);
  const completed = orders.filter(order => order.status === "COMPLETED" && order.completedAt &&
    new Date(order.completedAt) >= start && new Date(order.completedAt) < endExclusive &&
    (user.role !== "MECANICO" || order.responsibleId === user.id));
  const groups = new Map<number | null, ServiceOrder[]>();
  for (const order of completed) {
    const id = order.responsibleId ?? null;
    const group = groups.get(id) ?? [];
    group.push(order);
    groups.set(id, group);
  }
  const mechanics: MechanicReportRow[] = Array.from(groups, ([mechanicId, rows]) => ({
    mechanicId,
    mechanicName: rows[0].responsibleName ?? "Sem mecânico responsável",
    ...totals(rows),
    ...(user.role === "ADMIN" ? commissionSummary(rows, users, laborCents) : {}),
  }));
  mechanics.sort((a, b) => (b.totalRevenue ?? 0) - (a.totalRevenue ?? 0) ||
    a.mechanicName.localeCompare(b.mechanicName) || (a.mechanicId ?? 0) - (b.mechanicId ?? 0));
  const summary = totals(completed);
  return {
    from: from as string,
    to: to as string,
    mechanics: user.role === "ADMIN" ? mechanics : mechanics.map(hideRevenue),
    totals: user.role === "ADMIN" ? summary : hideRevenue(summary),
  };
}
