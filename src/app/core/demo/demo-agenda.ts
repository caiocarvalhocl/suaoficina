import type { AgendaOrder, AgendaResponse } from "../services/agenda.service";
import type { DemoDatabase, DemoUser } from "./demo-data";
import { DemoHttpError } from "./demo-http-error";
import { parseOptionalDate } from "./demo-list-query";
import { responsibleNameOf } from "./demo-responsible";

function dateKey(date: Date): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

function activeOrders(db: DemoDatabase, user: DemoUser) {
  return db.orders.filter(order => ["QUOTE", "OPEN", "IN_PROGRESS", "WAITING_PARTS"].includes(order.status ?? "") &&
    (user.role !== "MECANICO" || order.responsibleId === user.id));
}

export function agendaCounts(db: DemoDatabase, user: DemoUser) {
  const today = dateKey(new Date());
  const orders = activeOrders(db, user);
  return {
    deliveriesToday: orders.filter(order => order.expectedDeliveryAt?.slice(0, 10) === today).length,
    overdueCount: orders.filter(order => order.expectedDeliveryAt && order.expectedDeliveryAt.slice(0, 10) < today).length,
    unscheduledCount: orders.filter(order => !order.expectedDeliveryAt && order.status !== "QUOTE").length,
  };
}

export function buildAgenda(db: DemoDatabase, user: DemoUser, from: string | undefined, to: string | undefined): AgendaResponse {
  const start = parseOptionalDate(from);
  const end = parseOptionalDate(to);
  if (!start || !end) throw DemoHttpError.badRequest("As datas inicial e final da agenda são obrigatórias");
  if (start > end) throw DemoHttpError.badRequest("A data inicial da agenda não pode ser posterior à data final");
  if (Math.round((end.getTime() - start.getTime()) / 86400000) >= 62) throw DemoHttpError.badRequest("O período da agenda não pode exceder 62 dias");
  const cards: AgendaOrder[] = activeOrders(db, user).filter(order => order.expectedDeliveryAt).map(order => ({
    id: order.id!,
    status: order.status!,
    expectedDeliveryAt: order.expectedDeliveryAt!,
    clientName: order.clientName ?? "",
    vehiclePlate: order.vehiclePlate ?? "",
    vehicleModel: order.vehicleModel ?? "",
    responsibleId: order.responsibleId ?? null,
    responsibleName: responsibleNameOf(db.users, order),
    reportedProblem: order.reportedProblem?.slice(0, 120) ?? null,
    ...(user.role !== "MECANICO" ? { totalAmount: order.totalAmount } : {}),
  })).sort((a, b) => a.expectedDeliveryAt.localeCompare(b.expectedDeliveryAt) || a.id - b.id);
  const days: AgendaResponse["days"] = [];
  for (const date = new Date(start); date <= end; date.setDate(date.getDate() + 1)) {
    const key = dateKey(date);
    days.push({ date: key, orders: cards.filter(card => card.expectedDeliveryAt.slice(0, 10) === key) });
  }
  const today = dateKey(new Date());
  const overdue = cards.filter(card => card.expectedDeliveryAt.slice(0, 10) < today);
  return { from: from!, to: to!, days, overdue: overdue.slice(0, 50), overdueTotal: overdue.length, unscheduledCount: agendaCounts(db, user).unscheduledCount };
}
