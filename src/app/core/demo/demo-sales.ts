import type { Sale, SaleRequest } from "../services/sale.service";
import type { DemoDatabase, DemoUser } from "./demo-data";
import type { DemoRequest, DemoResponse } from "./demo-backend";
import { DemoHttpError } from "./demo-http-error";
import { assertAdmin, assertStaff } from "./demo-permissions";
import { MALFORMED_PARAMETER_MESSAGE, parseOptionalId, parsePeriod, parseSort, sortRows } from "./demo-list-query";
import { localTimestamp, paginateRows, validMoney, validateMethod, workshopDayOf } from "./demo-payables";
import { toCents } from "./demo-payments";

export class DemoSales {
  rows: Sale[] = [];
  private keys = new Map<string, { hash: string; sale: Sale }>();

  snapshot() { return { rows: this.rows, keys: this.keys }; }

  restore(snapshot: ReturnType<DemoSales["snapshot"]>): void {
    this.rows = snapshot.rows;
    this.keys = snapshot.keys;
  }

  reset(db: DemoDatabase): void {
    this.rows = [];
    this.keys.clear();
    const product = db.products.filter(p => p.active && p.stockQuantity >= 3 && p.salePrice > 0).sort((a, b) => b.stockQuantity - a.stockQuantity)[0];
    if (!product?.id) return;
    for (const clientId of [null, db.clients[0]?.id ?? null]) {
      this.create(db, db.users[0], { clientId, customerName: null, discountAmount: 0, notes: "", items: [{ productId: product.id, quantity: 1 }], payments: [{ method: "PIX", amount: product.salePrice }] });
    }
  }

  private create(db: DemoDatabase, user: DemoUser, body: SaleRequest): Sale {
    const errors: Record<string, string> = {};
    if (!body.items?.length) errors["items"] = "não deve estar vazio";
    if (!body.payments?.length) errors["payments"] = "não deve estar vazio";
    else if (body.payments.length > 5) errors["payments"] = "tamanho deve estar entre 0 e 5";
    if ((body.notes?.length ?? 0) > 500) errors["notes"] = "tamanho deve estar entre 0 e 500";
    if ((body.customerName?.length ?? 0) > 120) errors["customerName"] = "tamanho deve estar entre 0 e 120";
    if (Object.keys(errors).length) throw DemoHttpError.validation(errors);
    const client = db.clients.find(c => c.id === body.clientId);
    if (body.clientId != null && !client) throw DemoHttpError.notFound(`Cliente não encontrado com id: ${body.clientId}`);
    const now = localTimestamp();
    const id = this.rows.length + 1;
    const items = body.items.map((item, index) => {
      if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 1000000) throw DemoHttpError.validation({ [`items[${index}].quantity`]: "deve estar entre 1 e 1000000" });
      const product = db.products.find(p => p.id === item.productId);
      if (!product) throw DemoHttpError.notFound(`Produto não encontrado com id: ${item.productId}`);
      if (!product.active) throw DemoHttpError.badRequest("Produto inativo");
      return { id: id * 1000000 + index, productId: item.productId, description: product.name, quantity: item.quantity, unitPrice: product.salePrice, lineTotal: toCents(product.salePrice) * item.quantity / 100 };
    });
    const subtotal = items.reduce((sum, item) => sum + toCents(item.lineTotal), 0);
    const discount = body.discountAmount ?? 0;
    if (discount < 0 || discount > 0 && !validMoney(discount, Number.MAX_SAFE_INTEGER / 100)) throw DemoHttpError.validation({ discountAmount: "deve ser maior que ou igual a 0" });
    if (toCents(discount) > subtotal) throw DemoHttpError.badRequest(`Desconto (R$ ${discount.toFixed(2)}) não pode ser maior que o subtotal da venda (R$ ${(subtotal / 100).toFixed(2)})`);
    const total = subtotal - toCents(discount);
    if (total <= 0) throw DemoHttpError.badRequest("O total da venda deve ser maior que zero");
    const payments = body.payments.map((p, index) => {
      validateMethod(p.method);
      if (!validMoney(p.amount, Number.MAX_SAFE_INTEGER / 100)) throw DemoHttpError.validation({ [`payments[${index}].amount`]: "deve ser maior que ou igual a 0.01" });
      return { id: id * 5 + index, method: p.method, amount: p.amount, paidAt: now, reversed: false, reversedAt: null, reversalReason: null };
    });
    if (payments.reduce((sum, p) => sum + toCents(p.amount), 0) !== total) throw DemoHttpError.badRequest("A soma dos pagamentos deve ser igual ao total da venda");
    const sale: Sale = { id, status: "COMPLETED", clientId: client?.id ?? null, clientName: client?.name ?? null, customerName: client ? null : body.customerName ?? null,
      subtotalAmount: subtotal / 100, discountAmount: discount, totalAmount: total / 100, notes: body.notes ?? null, userId: user.id!, userName: user.name,
      createdAt: now, cancelled: false, cancelledAt: null, cancelledBy: null, cancelledByName: null, cancellationReason: null, items, payments, fiscalDocuments: null };
    this.move(db, sale, user, "OUT", now);
    this.rows.push(sale);
    return sale;
  }

  private move(db: DemoDatabase, sale: Sale, user: DemoUser, type: "IN" | "OUT", now: string): void {
    const quantities = new Map(db.products.map(p => [p.id, p.stockQuantity]));
    for (const item of sale.items) {
      const previous = quantities.get(item.productId) ?? 0;
      const next = previous + (type === "IN" ? item.quantity : -item.quantity);
      if (next < 0) throw DemoHttpError.badRequest(`Estoque insuficiente. Disponível: ${previous}`);
      if (next > 2147483647) throw DemoHttpError.badRequest("Quantidade resultante excede o limite permitido");
      quantities.set(item.productId, next);
    }
    let id = Math.max(0, ...db.movements.map(m => m.id ?? 0)) + 1;
    for (const item of sale.items) {
      const product = db.products.find(p => p.id === item.productId)!;
      const previousQuantity = product.stockQuantity;
      product.stockQuantity += type === "IN" ? item.quantity : -item.quantity;
      product.lowStock = product.stockQuantity <= (product.minimumStock ?? 0);
      db.movements.push({ id: id++, saleId: sale.id, productId: item.productId, productName: product.name, type, quantity: item.quantity, previousQuantity, newQuantity: product.stockQuantity,
        costPriceBefore: product.costPrice ?? null, costPriceAfter: product.costPrice ?? null, reason: type === "OUT" ? `Venda de balcão #${sale.id}` : `Cancelamento da venda #${sale.id}`, userId: user.id, userName: user.name, createdAt: now });
    }
  }

  handle(db: DemoDatabase, user: DemoUser, rest: string[], req: DemoRequest, authorized: (id: number) => boolean): DemoResponse {
    assertStaff(user);
    const method = req.method.toUpperCase();
    if (method === "POST" && rest[1] === "cancel") assertAdmin(user);
    if (method === "POST" && !rest.length) {
      const key = req.idempotencyKey;
      if (key != null && !/^[A-Za-z0-9_-]{1,64}$/.test(key)) throw DemoHttpError.badRequest("Chave de idempotência inválida");
      const body = (req.body ?? {}) as SaleRequest;
      const hash = JSON.stringify({ clientId: body.clientId ?? null, customerName: body.customerName ?? null, discountAmount: body.discountAmount ?? 0, notes: body.notes ?? null, items: body.items?.map(i => [i.productId, i.quantity]), payments: body.payments?.map(p => [p.method, p.amount]) });
      const scopedKey = `${user.id}:${key}`;
      const previous = key == null ? undefined : this.keys.get(scopedKey);
      if (previous) {
        if (previous.hash !== hash) throw new DemoHttpError(409, "Chave de idempotência já usada com outros dados");
        return { status: 200, body: structuredClone(previous.sale) };
      }
      const sale = this.create(db, user, body);
      if (key != null) this.keys.set(scopedKey, { hash, sale });
      return { status: 201, body: structuredClone(sale) };
    }
    if (method === "GET" && !rest.length) {
      const p = req.params;
      parsePeriod(p["createdFrom"], p["createdTo"], "criação");
      const clientId = parseOptionalId(p["clientId"]);
      if (p["status"] && !["COMPLETED", "CANCELLED"].includes(p["status"])) throw DemoHttpError.badRequest(MALFORMED_PARAMETER_MESSAGE);
      const term = (p["search"] ?? "").trim().toLowerCase();
      const filtered = this.rows.filter(s => (!p["status"] || s.status === p["status"]) && (clientId === null || s.clientId === clientId) &&
        (!p["createdFrom"] || workshopDayOf(s.createdAt) >= p["createdFrom"]) && (!p["createdTo"] || workshopDayOf(s.createdAt) <= p["createdTo"]) &&
        (!term || [s.clientName, s.customerName, ...s.items.map(i => i.description)].some(v => v?.toLowerCase().includes(term))));
      const fields = ["id", "createdAt", "status", "subtotalAmount", "discountAmount", "totalAmount"];
      const sort = parseSort(p["sort"], fields, { field: "createdAt", descending: true });
      return { status: 200, body: paginateRows(sortRows(filtered, sort, { id: s => s.id, createdAt: s => s.createdAt, status: s => s.status, subtotalAmount: s => s.subtotalAmount, discountAmount: s => s.discountAmount, totalAmount: s => s.totalAmount }), p) };
    }
    const sale = this.rows.find(s => s.id === Number(rest[0]));
    if (!sale) throw DemoHttpError.notFound(`Venda não encontrada com id: ${rest[0]}`);
    if (method === "GET" && rest.length === 1) return { status: 200, body: structuredClone(sale) };
    if (method === "POST" && rest[1] === "cancel") {
      const reason = (req.body as { reason?: string } | null)?.reason ?? "";
      if (reason.trim().length < 3 || reason.length > 255) throw DemoHttpError.validation({ reason: "tamanho deve estar entre 3 e 255" });
      if (sale.cancelled) throw DemoHttpError.badRequest("Venda já cancelada");
      if (authorized(sale.id)) throw DemoHttpError.badRequest("Cancele a nota fiscal antes de cancelar a venda");
      const now = localTimestamp();
      this.move(db, sale, user, "IN", now);
      Object.assign(sale, { status: "CANCELLED", cancelled: true, cancelledAt: now, cancelledBy: user.id, cancelledByName: user.name, cancellationReason: reason });
      sale.payments.forEach(p => Object.assign(p, { reversed: true, reversedAt: now, reversalReason: reason }));
      return { status: 200, body: structuredClone(sale) };
    }
    throw DemoHttpError.notFound("Recurso não encontrado");
  }
}
