import type { DemoDatabase } from "./demo-data";
import type { DemoRequest } from "./demo-backend";
import type { Payable } from "../services/payable.service";
import type { Sale } from "../services/sale.service";
import type { PaymentMethod } from "../services/payment.service";
import type { DelinquencyRow } from "../services/report.service";
import { localDay, paginateRows, workshopDayOf } from "./demo-payables";
import { activePaidCents, toCents } from "./demo-payments";
import { parseRevenuePeriod } from "./demo-revenue-report";
import { MALFORMED_PARAMETER_MESSAGE, parseOptionalDate, parseSort, sortRows } from "./demo-list-query";
import { DemoHttpError } from "./demo-http-error";

const methods: PaymentMethod[] = ["CASH", "PIX", "CARD", "CREDIT_CARD", "DEBIT_CARD"];
const sum = (rows: { amount: number }[]) => rows.reduce((total, row) => total + toCents(row.amount), 0) / 100;
const groups = (rows: { method: PaymentMethod; amount: number }[]) => methods.map(method => {
  const matching = rows.filter(row => row.method === method);
  return { method, count: matching.length, total: sum(matching) };
});

export function receipts(db: DemoDatabase, sales: Sale[], startDate: string | undefined, endDate: string | undefined) {
  parseRevenuePeriod(startDate, endDate);
  const within = (value: string | null) => workshopDayOf(value) >= startDate! && workshopDayOf(value) <= endDate!;
  const salePayments = sales.flatMap(sale => sale.payments);
  const payments = [...db.payments, ...salePayments];
  const active = payments.filter(p => !p.reversed && within(p.paidAt));
  return { startDate, endDate, totalReceived: sum(active), paymentCount: active.length, byMethod: groups(active),
    reversedTotal: sum(payments.filter(p => p.reversed && within(p.reversedAt))),
    salesTotal: sum(salePayments.filter(p => !p.reversed && within(p.paidAt))) };
}

export function dailyCash(db: DemoDatabase, sales: Sale[], payables: Payable[], value: string | undefined, admin: boolean) {
  const date = value || localDay();
  parseOptionalDate(date);
  if (date > localDay()) throw DemoHttpError.badRequest("Data não pode ser futura");
  const report = receipts(db, sales, date, date);
  const netReceived = (toCents(report.totalReceived) - toCents(report.reversedTotal)) / 100;
  const paid = payables.filter(p => p.status === "PAID" && workshopDayOf(p.paidAt) === date && p.paymentMethod)
    .map(p => ({ method: p.paymentMethod!, amount: p.paidAmount ?? 0 }));
  const payablesPaidTotal = sum(paid);
  return { date, totalReceived: report.totalReceived, byMethod: report.byMethod, reversedTotal: report.reversedTotal, salesTotal: report.salesTotal,
    netReceived, payablesPaidTotal: admin ? payablesPaidTotal : null, payablesByMethod: admin ? groups(paid) : null,
    balance: admin ? (toCents(netReceived) - toCents(payablesPaidTotal)) / 100 : null };
}

export function delinquency(db: DemoDatabase, params: DemoRequest["params"]) {
  const min = Number(params["minDaysOverdue"] ?? 0);
  if (!Number.isInteger(min)) throw DemoHttpError.badRequest(MALFORMED_PARAMETER_MESSAGE);
  if (min < 0) throw DemoHttpError.badRequest("O mínimo de dias em atraso não pode ser negativo");
  const term = (params["search"] ?? "").trim().toLowerCase();
  const paid = activePaidCents(db.payments);
  const today = parseOptionalDate(localDay())!;
  const rows: (DelinquencyRow & { id: number })[] = [];
  for (const order of db.orders) {
    if (order.status !== "COMPLETED" || !order.completedAt || !order.id) continue;
    const total = toCents(order.totalAmount ?? 0);
    const amount = paid.get(order.id) ?? 0;
    const completed = parseOptionalDate(workshopDayOf(order.completedAt))!;
    const days = Math.round((today.getTime() - completed.getTime()) / 86400000);
    const client = db.clients.find(c => c.id === order.clientId);
    const vehicle = db.vehicles.find(v => v.id === order.vehicleId);
    if (!client?.id || !vehicle || total <= amount || days < min || ![client.name, client.phone, vehicle.licensePlate, String(order.id)].some(v => v?.toLowerCase().includes(term))) continue;
    rows.push({ id: order.id, orderId: order.id, clientId: client.id, clientName: client.name, clientPhone: client.phone ?? null, vehiclePlate: vehicle.licensePlate,
      totalAmount: total / 100, paidAmount: amount / 100, balance: (total - amount) / 100, completedAt: order.completedAt, daysSinceCompletion: days });
  }
  const accessors = { orderId: (r: DelinquencyRow) => r.orderId, clientName: (r: DelinquencyRow) => r.clientName, balance: (r: DelinquencyRow) => r.balance, totalAmount: (r: DelinquencyRow) => r.totalAmount, paidAmount: (r: DelinquencyRow) => r.paidAmount, completedAt: (r: DelinquencyRow) => r.completedAt, daysSinceCompletion: (r: DelinquencyRow) => r.daysSinceCompletion };
  const sort = parseSort(params["sort"], Object.keys(accessors), { field: "balance", descending: true });
  const page = paginateRows(sortRows(rows, sort, accessors).map(row => ({ orderId: row.orderId, clientId: row.clientId, clientName: row.clientName,
    clientPhone: row.clientPhone, vehiclePlate: row.vehiclePlate, totalAmount: row.totalAmount, paidAmount: row.paidAmount, balance: row.balance,
    completedAt: row.completedAt, daysSinceCompletion: row.daysSinceCompletion })), params);
  return { ...page, totalBalance: rows.reduce((total, row) => total + toCents(row.balance), 0) / 100, clientCount: new Set(rows.map(r => r.clientId)).size };
}
