import type { Payable, PayableRequest, PayablePayment, PayableSummary } from "../services/payable.service";
import type { DemoRequest, DemoResponse } from "./demo-backend";
import type { DemoDatabase, DemoUser } from "./demo-data";
import { DemoHttpError } from "./demo-http-error";
import { MALFORMED_PARAMETER_MESSAGE, parseOptionalBoolean, parseOptionalDate, parseOptionalId, parsePeriod, parseSort, sortRows } from "./demo-list-query";
import { assertAdmin } from "./demo-permissions";
import { toCents } from "./demo-payments";

const workshopClock = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "medium" });

export function localTimestamp(date = new Date()): string {
  return workshopClock.format(date).replace(" ", "T");
}

export function localDay(offset = 0): string {
  const date = new Date(`${localTimestamp().slice(0, 10)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function workshopDayOf(value: string | null | undefined): string {
  if (!value) return "";
  return /(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? localTimestamp(new Date(value)).slice(0, 10) : value.slice(0, 10);
}

export function payableSummary(rows: Payable[]): PayableSummary {
  const today = localDay();
  const open = rows.filter(row => row.status === "OPEN");
  const overdue = open.filter(row => row.dueDate < today);
  const sum = (items: Payable[]) => items.reduce((total, row) => total + toCents(row.amount), 0) / 100;
  return { openCount: open.length, openTotal: sum(open), overdueCount: overdue.length, overdueTotal: sum(overdue),
    dueTodayTotal: sum(open.filter(row => row.dueDate === today)),
    dueNext7DaysTotal: sum(open.filter(row => row.dueDate >= today && row.dueDate <= localDay(7))),
    paidThisMonthTotal: rows.filter(row => row.status === "PAID" && workshopDayOf(row.paidAt).startsWith(today.slice(0, 7)))
      .reduce((total, row) => total + toCents(row.paidAmount ?? 0), 0) / 100 };
}

export function seedPayables(db: DemoDatabase): Payable[] {
  return ["Aluguel", "Energia elétrica", "Internet", "Material de limpeza", "Contrato cancelado", "Compra de peças"].map((description, index) => ({
    id: index + 1, description, amount: 100 * (index + 1), dueDate: localDay([5, -3, 0, -2, 8, 2][index]),
    status: index === 3 ? "PAID" : index === 4 ? "CANCELLED" : "OPEN", overdue: index === 1,
    supplierId: index === 5 ? db.suppliers[0]?.id ?? null : null, invoiceNumber: null, notes: null,
    paidAt: index === 3 ? `${localDay()}T00:00:00` : null, paidAmount: index === 3 ? 400 : null,
    paymentMethod: index === 3 ? "PIX" : null, cancellationReason: index === 4 ? "Contrato encerrado" : null,
    userId: 1, createdAt: localTimestamp(), updatedAt: localTimestamp(),
  }));
}

export function paginateRows<T>(rows: T[], params: DemoRequest["params"]) {
  const requestedSize = Number(params["size"] ?? 20);
  const requestedPage = Number(params["page"] ?? 0);
  const size = Number.isInteger(requestedSize) && requestedSize > 0 ? Math.min(requestedSize, 100) : 20;
  const number = Number.isInteger(requestedPage) ? Math.max(0, requestedPage) : 0;
  return { content: rows.slice(number * size, (number + 1) * size), size, number,
    totalElements: rows.length, totalPages: Math.ceil(rows.length / size) };
}

export function validMoney(value: number, maximum = 99999999.99): boolean {
  return Number.isFinite(value) && value > 0 && value <= maximum && Math.abs(value * 100 - toCents(value)) < 0.000001;
}

export function validateMethod(method: string): void {
  if (method === "CARD") throw DemoHttpError.badRequest("Informe cartão de crédito ou débito");
  if (method == null) throw DemoHttpError.validation({ paymentMethod: "Forma de pagamento é obrigatória" });
  if (!["CASH", "PIX", "CREDIT_CARD", "DEBIT_CARD"].includes(method)) throw DemoHttpError.badRequest(MALFORMED_PARAMETER_MESSAGE);
}

export function handlePayables(rows: Payable[], db: DemoDatabase, user: DemoUser, rest: string[], req: DemoRequest): DemoResponse {
  assertAdmin(user);
  const today = localDay();
  const view = (row: Payable) => ({ ...row, overdue: row.status === "OPEN" && row.dueDate < today });
  const method = req.method.toUpperCase();
  const now = localTimestamp();
  const p = req.params;
  if (method === "GET" && rest[0] === "summary") return { status: 200, body: payableSummary(rows) };
  if (method === "GET" && !rest.length) {
    parsePeriod(p["dueFrom"], p["dueTo"], "vencimento");
    const overdue = parseOptionalBoolean(p["overdue"]);
    const supplierId = parseOptionalId(p["supplierId"]);
    if (p["status"] && !["OPEN", "PAID", "CANCELLED"].includes(p["status"])) throw DemoHttpError.badRequest(MALFORMED_PARAMETER_MESSAGE);
    const sort = parseSort(p["sort"], ["dueDate", "amount", "createdAt", "id"], { field: "dueDate", descending: false });
    const term = (p["search"] ?? "").trim().toLowerCase();
    const filtered = rows.map(view).filter(row => (!p["status"] || row.status === p["status"]) &&
      (overdue === null || row.overdue === overdue) && (supplierId === null || row.supplierId === supplierId) &&
      (!p["dueFrom"] || row.dueDate >= p["dueFrom"]) && (!p["dueTo"] || row.dueDate <= p["dueTo"]) &&
      [row.description, row.invoiceNumber].some(value => value?.toLowerCase().includes(term)));
    return { status: 200, body: paginateRows(sortRows(filtered, sort, { id: r => r.id, dueDate: r => r.dueDate, amount: r => r.amount, createdAt: r => r.createdAt }), p) };
  }
  const creating = method === "POST" && !rest.length;
  const row = creating ? { id: Math.max(0, ...rows.map(r => r.id)) + 1, status: "OPEN", userId: user.id, createdAt: now,
    paidAt: null, paidAmount: null, paymentMethod: null, cancellationReason: null } as Payable : rows.find(r => r.id === Number(rest[0]));
  if (!row) throw DemoHttpError.notFound(`Conta a pagar não encontrada com id: ${rest[0]}`);
  if (method === "GET" && rest.length === 1) return { status: 200, body: view(row) };
  if (creating || method === "PUT" && rest.length === 1) {
    if (row.status !== "OPEN") throw DemoHttpError.badRequest("Conta já paga ou cancelada não pode ser alterada");
    const body = (req.body ?? {}) as PayableRequest;
    const errors: Record<string, string> = {};
    if (!body.description?.trim()) errors["description"] = "Descrição é obrigatória";
    else if (body.description.length > 160) errors["description"] = "tamanho deve estar entre 0 e 160";
    if (body.amount == null) errors["amount"] = "Valor é obrigatório";
    else if (!validMoney(body.amount)) errors["amount"] = body.amount < 0.01 ? "deve ser maior que ou igual a 0.01" : "valor numérico fora dos limites (<8 dígitos>.<2 dígitos> esperado)";
    if (!parseOptionalDate(body.dueDate)) errors["dueDate"] = "Data de vencimento é obrigatória";
    if ((body.notes?.length ?? 0) > 500) errors["notes"] = "tamanho deve estar entre 0 e 500";
    if ((body.invoiceNumber?.length ?? 0) > 60) errors["invoiceNumber"] = "tamanho deve estar entre 0 e 60";
    if (Object.keys(errors).length) throw DemoHttpError.validation(errors);
    if (body.supplierId != null) {
      const supplier = db.suppliers.find(s => s.id === body.supplierId);
      if (!supplier) throw DemoHttpError.notFound(`Fornecedor não encontrado com id: ${body.supplierId}`);
      if (!supplier.active) throw DemoHttpError.badRequest("Fornecedor inativo");
    }
    Object.assign(row, { description: body.description, amount: body.amount, dueDate: body.dueDate, supplierId: body.supplierId ?? null, notes: body.notes ?? null, invoiceNumber: body.invoiceNumber ?? null });
    if (creating) rows.push(row);
  } else if (method === "POST" && rest[1] === "pay") {
    if (row.status === "PAID") throw DemoHttpError.badRequest("Conta já paga");
    if (row.status === "CANCELLED") throw DemoHttpError.badRequest("Conta cancelada não pode ser paga");
    const body = (req.body ?? {}) as PayablePayment;
    validateMethod(body.paymentMethod);
    const paidAt = body.paidAt ?? now;
    const paidAmount = body.paidAmount ?? row.amount;
    if (!Number.isFinite(Date.parse(paidAt))) throw DemoHttpError.badRequest(MALFORMED_PARAMETER_MESSAGE);
    const normalizedPaidAt = /(?:Z|[+-]\d{2}:\d{2})$/.test(paidAt) ? localTimestamp(new Date(paidAt)) : paidAt;
    if (normalizedPaidAt > now) throw DemoHttpError.badRequest("A data do pagamento não pode ser futura");
    if (!validMoney(paidAmount)) throw DemoHttpError.validation({ paidAmount: paidAmount < 0.01 ? "deve ser maior que ou igual a 0.01" : "valor numérico fora dos limites (<8 dígitos>.<2 dígitos> esperado)" });
    Object.assign(row, { status: "PAID", paidAt: normalizedPaidAt, paidAmount, paymentMethod: body.paymentMethod });
  } else if (method === "POST" && rest[1] === "cancel") {
    if (row.status !== "OPEN") throw DemoHttpError.badRequest("Conta já paga ou cancelada não pode ser cancelada");
    const reason = (req.body as { reason?: string } | null)?.reason ?? null;
    if (reason && reason.length > 500) throw DemoHttpError.validation({ reason: "tamanho deve estar entre 0 e 500" });
    Object.assign(row, { status: "CANCELLED", cancellationReason: reason });
  } else throw DemoHttpError.notFound("Recurso não encontrado");
  row.updatedAt = now;
  return { status: creating ? 201 : 200, body: view(row) };
}
