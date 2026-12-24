import { DemoBackend, DemoRequest } from "./demo-backend";
import { createDemoDatabase } from "./demo-data";
import {
  activePaidCents,
  excessPaymentMessage,
  itemCostStatus,
  parsePaymentStatus,
  presentBody,
  presentOrder,
  seedPayments,
  summarizePayment,
  validatePaymentRequest,
  validateReversal,
} from "./demo-payments";
import type { Payment } from "../services/payment.service";
import type { ServiceOrder } from "../services/service-order.service";

const MALFORMED = "Não foi possível processar a requisição. Verifique os dados enviados.";

const payment = (overrides: Partial<Payment> = {}): Payment => ({
  id: 1,
  serviceOrderId: 1,
  amount: 100,
  method: "PIX",
  paidAt: "2026-01-01T10:00:00.000Z",
  userId: 1,
  userName: "Administrador Demo",
  createdAt: "2026-01-01T10:00:00.000Z",
  reversed: false,
  reversalRequestPending: false,
  reversedAt: null,
  reversedByUserId: null,
  reversedByUserName: null,
  reversalReason: null,
  ...overrides,
});

const order = (overrides: Partial<ServiceOrder> = {}): ServiceOrder => ({
  id: 1,
  clientId: 1,
  vehicleId: 1,
  status: "COMPLETED",
  totalAmount: 300,
  items: [],
  ...overrides,
});

describe("demo payments rules", () => {
  describe("summarizePayment", () => {
    const paid = (cents: number) => new Map([[1, cents]]);

    it("is unpaid when nothing was paid", () => {
      expect(summarizePayment(order(), new Map())).toEqual({
        paymentStatus: "UNPAID",
        paidAmount: 0,
        remainingAmount: 300,
      });
    });

    it("is partial when something was paid", () => {
      expect(summarizePayment(order(), paid(10_000))).toEqual({
        paymentStatus: "PARTIAL",
        paidAmount: 100,
        remainingAmount: 200,
      });
    });

    it("is paid when the paid amount reaches the total", () => {
      expect(summarizePayment(order(), paid(30_000))).toEqual({
        paymentStatus: "PAID",
        paidAmount: 300,
        remainingAmount: 0,
      });
    });

    it("is paid without payments when the total is zero", () => {
      expect(summarizePayment(order({ totalAmount: 0 }), new Map())).toEqual({
        paymentStatus: "PAID",
        paidAmount: 0,
        remainingAmount: 0,
      });
    });

    it("uses the approved balance while an addendum is pending", () => {
      const approved = order({
        status: "OPEN", approvedAt: "2026-01-01T12:00:00", approvedTotal: 200,
        items: [{ type: "SERVICE", description: "Aditivo", quantity: 1, unitPrice: 100, totalPrice: 100, pendingApproval: true }],
      });
      expect(summarizePayment(approved, paid(5000))).toEqual({ paymentStatus: "PARTIAL", paidAmount: 50, remainingAmount: 150 });
    });

    for (const status of ["QUOTE", "OPEN", "IN_PROGRESS", "WAITING_PARTS", "CANCELLED", "REJECTED"] as const) {
      it(`is null for a ${status} order`, () => {
        expect(summarizePayment(order({ status }), paid(10_000))).toEqual({
          paymentStatus: null,
          paidAmount: null,
          remainingAmount: null,
        });
      });
    }

    it("does not accumulate floating point errors", () => {
      const summary = summarizePayment(order({ totalAmount: 0.3 }), paid(10 + 20));

      expect(summary.paymentStatus).toBe("PAID");
      expect(summary.remainingAmount).toBe(0);
    });
  });

  it("does not count reversed payments", () => {
    const paid = activePaidCents([
      payment({ id: 1, amount: 100 }),
      payment({ id: 2, amount: 50.5 }),
      payment({ id: 3, amount: 70, reversed: true }),
      payment({ id: 4, amount: 10, serviceOrderId: 2 }),
    ]);

    expect(paid.get(1)).toBe(15_050);
    expect(paid.get(2)).toBe(1_000);
  });

  describe("parsePaymentStatus", () => {
    it("returns null without a value", () => {
      expect(parsePaymentStatus(undefined)).toBeNull();
      expect(parsePaymentStatus("")).toBeNull();
    });

    it("accepts the three statuses", () => {
      expect(parsePaymentStatus("UNPAID")).toBe("UNPAID");
      expect(parsePaymentStatus("PARTIAL")).toBe("PARTIAL");
      expect(parsePaymentStatus("PAID")).toBe("PAID");
    });

    it("rejects anything else like the API does", () => {
      expect(() => parsePaymentStatus("paid")).toThrowMatching(
        (e) => (e as { status: number; message: string }).status === 400 && (e as Error).message === MALFORMED,
      );
    });
  });

  describe("validatePaymentRequest", () => {
    const now = new Date("2026-06-01T12:00:00");
    const validate = (body: Record<string, unknown>) => validatePaymentRequest(body, now);

    it("accepts an amount, a method and no date", () => {
      const { errors, request } = validate({ amount: 10.5, method: "CASH" });

      expect(errors).toEqual({});
      expect(request).toEqual({ amount: 10.5, method: "CASH", paidAt: null });
    });

    it("requires the amount and the method", () => {
      expect(validate({}).errors).toEqual({
        amount: "Valor é obrigatório",
        method: "Forma de pagamento é obrigatória",
      });
    });

    it("requires an amount above zero", () => {
      expect(validate({ amount: 0, method: "PIX" }).errors).toEqual({
        amount: "Valor deve ser maior que zero",
      });
      expect(validate({ amount: -5, method: "PIX" }).errors["amount"]).toBe(
        "Valor deve ser maior que zero",
      );
    });

    it("accepts the smallest amount", () => {
      expect(validate({ amount: 0.01, method: "PIX" }).errors).toEqual({});
    });

    it("allows at most two decimals and eight integer digits", () => {
      expect(validate({ amount: 10.123, method: "PIX" }).errors["amount"]).toBe(
        "Valor deve ter no máximo 2 casas decimais",
      );
      expect(validate({ amount: 123456789, method: "PIX" }).errors["amount"]).toBe(
        "Valor deve ter no máximo 2 casas decimais",
      );
      expect(validate({ amount: 12345678.99, method: "PIX" }).errors).toEqual({});
    });

    it("refuses a payment date in the future", () => {
      expect(
        validate({ amount: 10, method: "PIX", paidAt: "2026-06-01T12:00:01" }).errors,
      ).toEqual({ paidAt: "A data do pagamento não pode ser futura" });
    });

    it("accepts a payment date in the past or right now", () => {
      expect(validate({ amount: 10, method: "PIX", paidAt: "2026-06-01T12:00:00" }).errors).toEqual({});
      expect(validate({ amount: 10, method: "PIX", paidAt: "2026-05-31T09:00:00" }).errors).toEqual({});
    });

    it("treats malformed values as an unreadable body", () => {
      const unreadable = [
        { amount: "10", method: "PIX" },
        { amount: Number.NaN, method: "PIX" },
        { amount: 10, method: "BOLETO" },
        { amount: 10, method: 3 },
        { amount: 10, method: "PIX", paidAt: "ontem" },
        { amount: 10, method: "PIX", paidAt: 5 },
      ];
      unreadable.forEach((body) => {
        expect(() => validate(body)).toThrowMatching(
          (e) => (e as Error).message === MALFORMED,
        );
      });
    });

    it("handles a missing body", () => {
      expect(validatePaymentRequest(undefined, now).errors["amount"]).toBe("Valor é obrigatório");
    });
  });

  describe("validateReversal", () => {
    it("trims the reason", () => {
      expect(validateReversal({ reason: "  Valor errado  " })).toEqual({
        errors: {},
        reason: "Valor errado",
      });
    });

    it("requires a reason", () => {
      expect(validateReversal({}).errors).toEqual({ reason: "Motivo do estorno é obrigatório" });
      expect(validateReversal({ reason: "   " }).errors["reason"]).toBe(
        "Motivo do estorno é obrigatório",
      );
      expect(validateReversal(null).errors["reason"]).toBe("Motivo do estorno é obrigatório");
    });

    it("accepts 255 characters and refuses 256", () => {
      expect(validateReversal({ reason: "a".repeat(255) }).errors).toEqual({});
      expect(validateReversal({ reason: "a".repeat(256) }).errors["reason"]).toBe(
        "Motivo do estorno deve ter no máximo 255 caracteres",
      );
    });

    it("refuses a reason that is not text", () => {
      expect(() => validateReversal({ reason: 5 })).toThrowMatching(
        (e) => (e as Error).message === MALFORMED,
      );
    });
  });

  it("writes the excess message with the remaining amount to two decimals", () => {
    expect(excessPaymentMessage(150.5, 10_000)).toBe(
      "Pagamento (R$ 150.5) não pode ser maior que o valor restante da OS (R$ 100.00)",
    );
  });

  describe("cost presentation", () => {
    const costs = new Map([[2, 30]]);
    const costed = order({
      totalAmount: 250,
      items: [
        { id: 1, type: "SERVICE", description: "Mão de obra", quantity: 1, unitPrice: 50 },
        { id: 2, type: "PART", productId: 1, description: "Óleo", quantity: 2, unitPrice: 100 },
        { id: 3, type: "PART", productId: 11, description: "Lâmpada", quantity: 1, unitPrice: 20 },
        { id: 4, type: "PART", description: "Peça avulsa", quantity: 1, unitPrice: 5 },
      ],
    });

    it("classifies the items by their cost status", () => {
      const statuses = (costed.items ?? []).map((item) => itemCostStatus(item, costs));

      expect(statuses).toEqual(["NOT_APPLICABLE", "KNOWN", "UNKNOWN", "NOT_APPLICABLE"]);
    });

    it("shows item costs, order cost, margin and unknown items to an admin", () => {
      const view = presentOrder(costed, new Map(), costs, true);

      expect(view.items?.map((i) => [i.unitCost, i.totalCost, i.costStatus])).toEqual([
        [null, null, "NOT_APPLICABLE"],
        [30, 60, "KNOWN"],
        [null, null, "UNKNOWN"],
        [null, null, "NOT_APPLICABLE"],
      ]);
      expect(view.costAmount).toBe(60);
      expect(view.marginAmount).toBe(190);
      expect(view.unknownCostItems).toBe(1);
    });

    it("nulls every cost field for everyone else", () => {
      const view = presentOrder(costed, new Map(), costs, false);

      expect(view.costAmount).toBeNull();
      expect(view.marginAmount).toBeNull();
      expect(view.unknownCostItems).toBeNull();
      expect(
        view.items?.every((i) => i.unitCost === null && i.totalCost === null && i.costStatus === null),
      ).toBeTrue();
    });

    it("does not change the stored order", () => {
      presentOrder(costed, new Map(), costs, true);

      expect(costed.items?.[1].unitCost).toBeUndefined();
      expect((costed as ServiceOrder).costAmount).toBeUndefined();
    });

    it("presents the contents of a page and leaves other bodies alone", () => {
      const present = (o: ServiceOrder) => ({ ...o, notes: "visto" });

      expect((presentBody({ content: [order()], totalElements: 1 }, present) as { content: ServiceOrder[] }).content[0].notes).toBe("visto");
      expect((presentBody(order(), present) as ServiceOrder).notes).toBe("visto");
      expect(presentBody([order()], present)).toEqual([order()]);
      expect(presentBody({ count: 3 }, present)).toEqual({ count: 3 });
      expect(presentBody(null, present)).toBeNull();
    });
  });

  describe("seedPayments", () => {
    const db = createDemoDatabase();
    const completed = db.orders.filter((o) => o.status === "COMPLETED");

    it("is deterministic", () => {
      const again = seedPayments(db.orders, db.users, Date.now());

      expect(again.length).toBe(db.payments.length);
      expect(again.map((p) => p.amount)).toEqual(db.payments.map((p) => p.amount));
    });

    it("only pays completed orders and never above the total", () => {
      const paid = activePaidCents(db.payments);
      const byId = new Map(db.orders.map((o) => [o.id, o]));

      expect(db.payments.every((p) => byId.get(p.serviceOrderId)?.status === "COMPLETED")).toBeTrue();
      paid.forEach((cents, orderId) => {
        expect(cents).toBeLessThanOrEqual(Math.round((byId.get(orderId)?.totalAmount ?? 0) * 100));
      });
    });

    it("keeps unique ids and no payment in the future", () => {
      const ids = db.payments.map((p) => p.id);

      expect(new Set(ids).size).toBe(ids.length);
      expect(db.payments.every((p) => Date.parse(p.paidAt) <= Date.now())).toBeTrue();
    });

    it("covers the three payment statuses and reversed payments", () => {
      const paid = activePaidCents(db.payments);
      const statuses = new Set(completed.map((o) => summarizePayment(o, paid).paymentStatus));

      expect(statuses).toEqual(new Set(["UNPAID", "PARTIAL", "PAID"]));
      expect(db.payments.some((p) => p.reversed && p.reversalReason && p.reversedByUserName)).toBeTrue();
    });

    it("leaves recent orders more often unpaid than old ones", () => {
      const paid = activePaidCents(db.payments);
      const ratio = (orders: ServiceOrder[]) =>
        orders.filter((o) => summarizePayment(o, paid).paymentStatus === "PAID").length / orders.length;
      const age = (o: ServiceOrder) => (Date.now() - Date.parse(o.completedAt as string)) / 86_400_000;

      expect(ratio(completed.filter((o) => age(o) > 45))).toBeGreaterThan(
        ratio(completed.filter((o) => age(o) <= 7)),
      );
    });
  });
});

describe("DemoBackend payments", () => {
  let backend: DemoBackend;

  const call = (method: string, path: string, options: Partial<DemoRequest> = {}) =>
    backend.handle({
      method,
      path,
      params: {},
      body: undefined,
      authorization: "Bearer demo-token-1",
      ...options,
    });

  const asOperator = { authorization: "Bearer demo-token-2" };

  interface OrderView {
    id: number;
    createdAt: string;
    status: string;
    totalAmount: number;
    paymentStatus: string | null;
    paidAmount: number | null;
    remainingAmount: number | null;
    costAmount: number | null;
    marginAmount: number | null;
    unknownCostItems: number | null;
    items: {
      id: number;
      unitCost: number | null;
      totalCost: number | null;
      costStatus: string | null;
    }[];
  }

  interface PaymentView extends Payment {}

  const getOrder = (id: number, options: Partial<DemoRequest> = {}): OrderView =>
    call("GET", `/service-orders/${id}`, options).body as OrderView;

  const completedOrder = (
    items: Record<string, unknown>[] = [
      { type: "SERVICE", description: "Mão de obra", quantity: 1, unitPrice: 300 },
    ],
    discountAmount = 0,
  ): OrderView => {
    const created = call("POST", "/service-orders", {
      body: { clientId: 1, vehicleId: 1, items, discountAmount },
    }).body as OrderView;
    call("POST", `/service-orders/${created.id}/approval`);
    call("PATCH", `/service-orders/${created.id}/status`, { body: { status: "IN_PROGRESS" } });
    call("PATCH", `/service-orders/${created.id}/status`, { body: { status: "COMPLETED" } });
    return getOrder(created.id);
  };

  const register = (orderId: number, body: Record<string, unknown>, options: Partial<DemoRequest> = {}) =>
    call("POST", `/service-orders/${orderId}/payments`, { body, ...options });

  const reverse = (
    orderId: number,
    paymentId: number,
    body: Record<string, unknown> = { reason: "Valor digitado errado" },
    options: Partial<DemoRequest> = {},
  ) => call("POST", `/service-orders/${orderId}/payments/${paymentId}/reversal`, { body, ...options });

  const payments = (orderId: number, options: Partial<DemoRequest> = {}): PaymentView[] =>
    call("GET", `/service-orders/${orderId}/payments`, options).body as PaymentView[];

  const makeMechanic = (): void => {
    call("PUT", "/users/2", {
      body: { name: "Operador Demo", email: "operador@suaoficina.example", role: "MECANICO" },
    });
  };

  beforeEach(() => {
    backend = new DemoBackend();
  });

  describe("payment status on the order", () => {
    it("is unpaid with the whole total remaining right after completion", () => {
      const order = completedOrder();

      expect(order.paymentStatus).toBe("UNPAID");
      expect(order.paidAmount).toBe(0);
      expect(order.remainingAmount).toBe(300);
    });

    it("is null for an order that is not completed", () => {
      const quote = call("POST", "/service-orders", { body: { clientId: 1, vehicleId: 1 } })
        .body as OrderView;

      expect(quote.paymentStatus).toBeNull();
      expect(quote.paidAmount).toBeNull();
      expect(quote.remainingAmount).toBeNull();
    });

    it("moves from unpaid to partial to paid as payments arrive", () => {
      const { id } = completedOrder();

      register(id, { amount: 100, method: "CASH" });
      expect(getOrder(id)).toEqual(
        jasmine.objectContaining({ paymentStatus: "PARTIAL", paidAmount: 100, remainingAmount: 200 }),
      );

      register(id, { amount: 200, method: "PIX" });
      expect(getOrder(id)).toEqual(
        jasmine.objectContaining({ paymentStatus: "PAID", paidAmount: 300, remainingAmount: 0 }),
      );
    });

    it("applies the discount to what is owed", () => {
      const { id } = completedOrder(
        [{ type: "SERVICE", description: "Mão de obra", quantity: 1, unitPrice: 300 }],
        50,
      );

      expect(getOrder(id).remainingAmount).toBe(250);
      expect(register(id, { amount: 250, method: "CREDIT_CARD" }).status).toBe(201);
      expect(getOrder(id).paymentStatus).toBe("PAID");
    });

    it("is paid and accepts nothing when the discount equals the order", () => {
      const { id } = completedOrder(
        [{ type: "SERVICE", description: "Mão de obra", quantity: 1, unitPrice: 300 }],
        300,
      );

      expect(getOrder(id)).toEqual(
        jasmine.objectContaining({ paymentStatus: "PAID", paidAmount: 0, remainingAmount: 0 }),
      );
      const res = register(id, { amount: 0.01, method: "CASH" });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        message: "Pagamento (R$ 0.01) não pode ser maior que o valor restante da OS (R$ 0.00)",
      });
    });

    it("shows the payment fields in the list, in the vehicle history and in every order response", () => {
      const { id } = completedOrder();
      register(id, { amount: 100, method: "CASH" });

      const list = call("GET", "/service-orders", { params: { size: "5" } }).body as {
        content: OrderView[];
      };
      const history = call("GET", "/service-orders/vehicle/1", { params: { size: "100000" } }).body as {
        content: OrderView[];
      };

      expect(list.content[0]).toEqual(
        jasmine.objectContaining({ id, paymentStatus: "PARTIAL", remainingAmount: 200 }),
      );
      expect(history.content.find((o) => o.id === id)?.paymentStatus).toBe("PARTIAL");
    });

    it("does not touch the count endpoint or the decisions", () => {
      expect(call("GET", "/service-orders/count", { params: { status: "COMPLETED" } }).body).toEqual({
        count: jasmine.any(Number),
      });
      expect(Array.isArray(call("GET", "/service-orders/1/decisions").body)).toBeTrue();
    });
  });

  describe("registering", () => {
    it("returns 201 with the payment and who registered it", () => {
      const { id } = completedOrder();

      const res = register(id, { amount: 120.5, method: "CREDIT_CARD" }, asOperator);

      expect(res.status).toBe(201);
      expect(res.body).toEqual(
        jasmine.objectContaining({
          id: jasmine.any(Number),
          serviceOrderId: id,
          amount: 120.5,
          method: "CREDIT_CARD",
          userId: 2,
          userName: "Operador Demo",
          reversed: false,
          reversedAt: null,
          reversedByUserId: null,
          reversedByUserName: null,
          reversalReason: null,
          reversalRequestPending: false,
        }),
      );
    });

    it("keeps the informed payment date and defaults to now", () => {
      const { id, createdAt } = completedOrder();

      const informed = register(id, { amount: 10, method: "PIX", paidAt: createdAt })
        .body as Payment;
      const defaulted = register(id, { amount: 10, method: "PIX" }).body as Payment;

      expect(informed.paidAt).toBe(createdAt);
      expect(Math.abs(Date.now() - Date.parse(defaulted.paidAt))).toBeLessThan(5_000);
    });

    it("replays a payment with the same key even when the order is fully paid", () => {
      const { id } = completedOrder();
      const body = { amount: 300, method: "PIX" };
      const options = { idempotencyKey: "payment_123-key" };
      const first = register(id, body, options);
      const replay = register(id, body, options);

      expect(first.status).toBe(201);
      expect(replay.status).toBe(200);
      expect(replay.body).toEqual(first.body);
      expect(payments(id).length).toBe(1);
      expect(getOrder(id).paidAmount).toBe(300);
    });

    it("rejects changes to amount, method or payment date for the same key", () => {
      const { id, createdAt } = completedOrder();
      const body = { amount: 20, method: "PIX" };
      const options = { idempotencyKey: "payment-key" };
      expect(register(id, body, options).status).toBe(201);

      for (const change of [{ amount: 30 }, { method: "CASH" }, { paidAt: createdAt }]) {
        const result = register(id, { ...body, ...change }, options);
        expect(result.status).toBe(409);
        expect(result.body).toEqual({ message: "Chave de idempotência já usada com outros dados" });
      }
      expect(payments(id).length).toBe(1);
    });

    it("allows the same key on different orders and replays an explicit payment date", () => {
      const first = completedOrder();
      const second = completedOrder();
      const options = { idempotencyKey: "a".repeat(64) };
      const body = { amount: 20, method: "PIX", paidAt: first.createdAt };
      const original = register(first.id, body, options);
      expect(original.status).toBe(201);
      const replay = register(first.id, body, options);
      expect(replay.status).toBe(200);
      expect(replay.body).toEqual(original.body);
      expect(register(second.id, { amount: 10, method: "CASH" }, options).status).toBe(201);
    });

    it("rejects a payment date before order creation with or without a key", () => {
      const { id, createdAt } = completedOrder();
      const paidAt = new Date(Date.parse(createdAt) - 1000).toISOString();
      const body = { amount: 20, method: "PIX", paidAt };
      for (const options of [{}, { idempotencyKey: "payment-key" }]) {
        const result = register(id, body, options);
        expect(result.status).toBe(400);
        expect(result.body).toEqual({ message: "A data do pagamento não pode ser anterior à criação da ordem de serviço" });
      }
      expect(payments(id)).toEqual([]);
      expect(register(id, { ...body, paidAt: createdAt }, { idempotencyKey: "payment-key" }).status).toBe(201);
    });

    it("rejects empty, oversized and malformed keys", () => {
      const { id } = completedOrder();
      for (const idempotencyKey of ["", "a".repeat(65), "invalid key", "key!", "key\n"]) {
        const result = register(id, { amount: 20, method: "PIX" }, { idempotencyKey });
        expect(result.status).toBe(400);
        expect(result.body).toEqual({ message: "Chave de idempotência inválida" });
      }
      expect(payments(id)).toEqual([]);
    });

    it("never reuses a payment id", () => {
      const { id } = completedOrder();

      const first = register(id, { amount: 10, method: "PIX" }).body as Payment;
      const second = register(id, { amount: 10, method: "PIX" }).body as Payment;

      expect(second.id).toBeGreaterThan(first.id);
      expect(first.id).toBeGreaterThan(Math.max(...createDemoDatabase().payments.map((p) => p.id)));
    });

    it("refuses a payment above the remaining amount, with the API message", () => {
      const { id } = completedOrder();
      register(id, { amount: 100, method: "CASH" });

      const res = register(id, { amount: 200.5, method: "PIX" });

      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        message: "Pagamento (R$ 200.5) não pode ser maior que o valor restante da OS (R$ 200.00)",
      });
      expect(payments(id).length).toBe(1);
    });

    it("accepts a payment of exactly the remaining amount, also with cents", () => {
      const { id } = completedOrder([
        { type: "SERVICE", description: "Mão de obra", quantity: 1, unitPrice: 100.1 },
      ]);

      register(id, { amount: 0.1, method: "CASH" });

      expect(register(id, { amount: 100, method: "PIX" }).status).toBe(201);
      expect(getOrder(id).paymentStatus).toBe("PAID");
    });

    for (const status of ["OPEN", "IN_PROGRESS", "WAITING_PARTS"]) {
      it(`accepts deposits in ${status} and rejects legacy CARD`, () => {
        const created = call("POST", "/service-orders", {
          body: { clientId: 1, vehicleId: 1, items: [{ type: "SERVICE", description: "Revisão", quantity: 1, unitPrice: 100 }] },
        }).body as OrderView;
        call("POST", `/service-orders/${created.id}/approval`);
        if (status !== "OPEN") call("PATCH", `/service-orders/${created.id}/status`, { body: { status: "IN_PROGRESS" } });
        if (status === "WAITING_PARTS") call("PATCH", `/service-orders/${created.id}/status`, { body: { status } });
        expect(register(created.id, { amount: 10, method: "CARD" }).body).toEqual({ message: "Informe cartão de crédito ou débito" });
        expect(register(created.id, { amount: 60, method: "PIX" }).status).toBe(201);
        expect(getOrder(created.id).paymentStatus).toBe("PARTIAL");
        expect(call("PATCH", `/service-orders/${created.id}/status`, { body: { status: "CANCELLED" } }).body)
          .toEqual({ message: "Estorne os pagamentos antes de cancelar a OS." });
        if (status !== "WAITING_PARTS") {
          expect(call("PUT", `/service-orders/${created.id}`, { body: { clientId: 1, vehicleId: 1, discountAmount: 50 } }).body)
            .toEqual({ message: "O total da OS não pode ficar abaixo do valor já pago. Estorne um pagamento antes." });
        }
      });
    }

    for (const status of ["QUOTE", "CANCELLED", "REJECTED"]) {
      it(`refuses a payment on a ${status} order with 400`, () => {
        const created = call("POST", "/service-orders", {
          body: {
            clientId: 1,
            vehicleId: 1,
            items: [{ type: "SERVICE", description: "Mão de obra", quantity: 1, unitPrice: 100 }],
          },
        }).body as OrderView;
        const step = (path: string, body?: unknown) =>
          call(path.startsWith("/") ? "POST" : "PATCH", `/service-orders/${created.id}${path}`, { body });
        if (status === "REJECTED") step("/rejection", {});
        if (status !== "QUOTE" && status !== "REJECTED" && status !== "CANCELLED") step("/approval");
        if (status === "IN_PROGRESS" || status === "WAITING_PARTS") {
          call("PATCH", `/service-orders/${created.id}/status`, { body: { status: "IN_PROGRESS" } });
        }
        if (status === "WAITING_PARTS") {
          call("PATCH", `/service-orders/${created.id}/status`, { body: { status: "WAITING_PARTS" } });
        }
        if (status === "CANCELLED") {
          call("PATCH", `/service-orders/${created.id}/status`, { body: { status: "CANCELLED" } });
        }
        expect(getOrder(created.id).status).toBe(status);

        const res = register(created.id, { amount: 10, method: "PIX" });

        expect(res.status).toBe(400);
        expect(res.body).toEqual({ message: "Só é possível registrar pagamento em OS aprovada ou concluída" });
      });
    }

    it("answers 404 for an unknown order", () => {
      const res = register(999999, { amount: 10, method: "PIX" });

      expect(res.status).toBe(404);
      expect(res.body).toEqual({ message: "Ordem de serviço não encontrada com id: 999999" });
    });

    describe("validation", () => {
      let id: number;

      beforeEach(() => {
        id = completedOrder().id;
      });

      const errorsOf = (body: Record<string, unknown>) => {
        const res = register(id, body);
        expect(res.status).toBe(400);
        expect(res.body).toEqual(
          jasmine.objectContaining({ error: "Erro de validação", message: "Campos inválidos" }),
        );
        return (res.body as { errors: Record<string, string> }).errors;
      };

      it("requires the amount and the method", () => {
        expect(errorsOf({})).toEqual({
          amount: "Valor é obrigatório",
          method: "Forma de pagamento é obrigatória",
        });
      });

      it("requires an amount above zero", () => {
        expect(errorsOf({ amount: 0, method: "PIX" })).toEqual({ amount: "Valor deve ser maior que zero" });
        expect(errorsOf({ amount: -1, method: "PIX" })).toEqual({ amount: "Valor deve ser maior que zero" });
      });

      it("allows two decimals at most", () => {
        expect(errorsOf({ amount: 10.123, method: "PIX" })).toEqual({
          amount: "Valor deve ter no máximo 2 casas decimais",
        });
      });

      it("refuses a future payment date", () => {
        const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 19);

        expect(errorsOf({ amount: 10, method: "PIX", paidAt: tomorrow })).toEqual({
          paidAt: "A data do pagamento não pode ser futura",
        });
      });

      it("answers the generic message for an unknown method", () => {
        const res = register(id, { amount: 10, method: "BOLETO" });

        expect(res.status).toBe(400);
        expect(res.body).toEqual({ message: MALFORMED });
      });

      it("validates before looking for the order", () => {
        const res = register(999999, { amount: 0, method: "PIX" });

        expect(res.status).toBe(400);
      });

      it("records nothing when the request is invalid", () => {
        register(id, { amount: 0, method: "PIX" });

        expect(payments(id)).toEqual([]);
      });
    });
  });

  describe("reversal", () => {
    let id: number;
    let paymentId: number;

    beforeEach(() => {
      id = completedOrder().id;
      paymentId = (register(id, { amount: 100, method: "PIX" }).body as Payment).id;
    });

    it("keeps the payment flagged as reversed with who, when and why", () => {
      call("PUT", "/users/2", { body: { name: "Operador Demo", email: "operador@suaoficina.example", role: "OPERADOR", canReversePayments: true } });
      const res = reverse(id, paymentId, { reason: "  Valor digitado errado  " }, asOperator);

      expect(res.status).toBe(200);
      expect(res.body).toEqual(
        jasmine.objectContaining({
          id: paymentId,
          amount: 100,
          reversed: true,
          reversedByUserId: 2,
          reversedByUserName: "Operador Demo",
          reversalReason: "Valor digitado errado",
          reversedAt: jasmine.any(String),
        }),
      );
      expect(payments(id).length).toBe(1);
      expect(payments(id)[0].reversed).toBeTrue();
    });

    it("stops counting the payment as paid and keeps the order status", () => {
      reverse(id, paymentId);

      expect(getOrder(id)).toEqual(
        jasmine.objectContaining({
          status: "COMPLETED",
          paymentStatus: "UNPAID",
          paidAmount: 0,
          remainingAmount: 300,
        }),
      );
    });

    it("lets the right payment be registered again afterwards, even above the old limit", () => {
      const full = (register(id, { amount: 200, method: "CASH" }).body as Payment).id;
      expect(register(id, { amount: 1, method: "CASH" }).status).toBe(400);

      reverse(id, full);

      expect(register(id, { amount: 200, method: "CREDIT_CARD" }).status).toBe(201);
      expect(getOrder(id).paymentStatus).toBe("PAID");
    });

    it("lets admin and authorized operators reverse a payment registered by someone else", () => {
      const byAdmin = (register(id, { amount: 10, method: "CASH" }).body as Payment).id;
      const byOperator = (register(id, { amount: 10, method: "CASH" }, asOperator).body as Payment).id;

      expect(reverse(id, byOperator).status).toBe(200);
      const forbidden = reverse(id, byAdmin, { reason: "Engano" }, asOperator);
      expect(forbidden.status).toBe(403);
      expect(forbidden.body).toEqual({ message: "É necessária a aprovação do administrador para estornar pagamentos. Solicite o estorno." });
      call("PUT", "/users/2", { body: { name: "Operador Demo", email: "operador@suaoficina.example", role: "OPERADOR", canReversePayments: true } });
      expect(reverse(id, byAdmin, { reason: "Engano" }, asOperator).status).toBe(200);
    });

    it("requests, lists, denies and approves reversals with admin authorization", () => {
      const path = `/service-orders/${id}/payments/${paymentId}/reversal-requests`;
      const global = "/payment-reversal-requests";
      const options = { ...asOperator, body: { reason: "Engano" } };
      expect(call("POST", path, options).status).toBe(201);
      expect(payments(id)[0].reversalRequestPending).toBeTrue();
      const duplicate = call("POST", path, options);
      expect(duplicate.status).toBe(409);
      expect(duplicate.body).toEqual({ message: "Já existe uma solicitação de estorno pendente para este pagamento" });
      expect(call("GET", global, asOperator).status).toBe(403);
      expect(call("GET", `/service-orders/${id}/payments/reversal-requests`, asOperator).status).toBe(200);
      expect(call("GET", global, { params: { status: "PENDING", page: "0", size: "5" } }).body).toEqual(jasmine.objectContaining({ totalElements: 1 }));
      expect(call("POST", global + "/1/approve", asOperator).status).toBe(403);
      expect(call("POST", global + "/1/deny", { body: { reason: "Motivo" } }).status).toBe(200);
      expect(payments(id)[0].reversalRequestPending).toBeFalse();
      const decided = call("POST", global + "/1/approve");
      expect(decided.status).toBe(409);
      expect(decided.body).toEqual({ message: "Solicitação já decidida" });
      expect(call("POST", path, options).status).toBe(201);
      expect(call("POST", global + "/2/approve").status).toBe(200);
      expect(payments(id)[0].reversed).toBeTrue();
      expect(payments(id)[0].reversalRequestPending).toBeFalse();
      expect(call("POST", path, options).status).toBe(400);
    });

    it("blocks mechanics from requesting or listing reversals", () => {
      makeMechanic();
      const path = `/service-orders/${id}/payments`;
      expect(call("POST", `${path}/${paymentId}/reversal-requests`, { ...asOperator, body: { reason: "Engano" } }).status).toBe(403);
      expect(call("GET", `${path}/reversal-requests`, asOperator).status).toBe(403);
      expect(call("GET", "/payment-reversal-requests", asOperator).status).toBe(403);
    });

    it("automatically denies a pending request when the payment is directly reversed", () => {
      const path = `/service-orders/${id}/payments/${paymentId}/reversal-requests`;
      expect(call("POST", path, { body: { reason: "Engano" } }).status).toBe(201);
      expect(reverse(id, paymentId).status).toBe(200);
      const result = call("POST", "/payment-reversal-requests/1/approve");
      expect(result.status).toBe(409);
      expect(payments(id)[0].reversalRequestPending).toBeFalse();
      expect(call("GET", `/service-orders/${id}/payments/reversal-requests`).body).toEqual([jasmine.objectContaining({ status: "DENIED", decidedBy: null, denialReason: "Encerrada automaticamente: o pagamento foi estornado" })]);
    });

    it("normalizes the direct reversal permission for other roles", () => {
      const profile = { name: "Operador Demo", email: "operador@suaoficina.example", canReversePayments: true };
      const granted = call("PUT", "/users/2", { body: { ...profile, role: "OPERADOR" } });
      expect(granted.body).toEqual(jasmine.objectContaining({ canReversePayments: true }));
      expect(call("GET", "/users/me", asOperator).body).toEqual(jasmine.objectContaining({ canReversePayments: true }));
      const mechanic = call("PUT", "/users/2", { body: { ...profile, role: "MECANICO" } });
      expect(mechanic.body).toEqual(jasmine.objectContaining({ canReversePayments: false }));
    });

    it("refuses to reverse twice", () => {
      reverse(id, paymentId);

      const res = reverse(id, paymentId);

      expect(res.status).toBe(400);
      expect(res.body).toEqual({ message: "Pagamento já estornado" });
    });

    it("answers 404 for a payment that does not belong to the order", () => {
      const other = completedOrder().id;

      const res = reverse(other, paymentId);

      expect(res.status).toBe(404);
      expect(res.body).toEqual({ message: `Pagamento não encontrado com id: ${paymentId}` });
      expect(payments(id)[0].reversed).toBeFalse();
    });

    it("answers 404 for an unknown payment and an unknown order", () => {
      expect(reverse(id, 99999999).status).toBe(404);
      expect(reverse(999999, paymentId).status).toBe(404);
    });

    it("requires a reason of at most 255 characters", () => {
      const missing = reverse(id, paymentId, {});
      const blank = reverse(id, paymentId, { reason: "   " });
      const long = reverse(id, paymentId, { reason: "a".repeat(256) });

      expect(missing.status).toBe(400);
      expect((missing.body as { errors: unknown }).errors).toEqual({
        reason: "Motivo do estorno é obrigatório",
      });
      expect((blank.body as { errors: unknown }).errors).toEqual({
        reason: "Motivo do estorno é obrigatório",
      });
      expect((long.body as { errors: unknown }).errors).toEqual({
        reason: "Motivo do estorno deve ter no máximo 255 caracteres",
      });
      expect(payments(id)[0].reversed).toBeFalse();
    });

    it("accepts a reason of exactly 255 characters", () => {
      expect(reverse(id, paymentId, { reason: "a".repeat(255) }).status).toBe(200);
    });

    it("does not offer edit or delete on a payment", () => {
      expect(call("PUT", `/service-orders/${id}/payments/${paymentId}`, { body: {} }).status).toBe(404);
      expect(call("DELETE", `/service-orders/${id}/payments/${paymentId}`).status).toBe(404);
      expect(call("PATCH", `/service-orders/${id}/payments`, { body: {} }).status).toBe(404);
    });
  });

  describe("listing", () => {
    it("lists the payments of an order oldest first, reversed ones included", () => {
      jasmine.clock().withMock(() => {
        jasmine.clock().mockDate(new Date());
        const { id, createdAt } = completedOrder();
        jasmine.clock().tick(1000);
        const late = (register(id, { amount: 10, method: "CASH" }).body as Payment).id;
        const early = (register(id, { amount: 20, method: "PIX", paidAt: createdAt }).body as Payment).id;
        reverse(id, late);

        const list = payments(id);

        expect(list.map((p) => p.id)).toEqual([early, late]);
        expect(list.map((p) => p.reversed)).toEqual([false, true]);
      });
    });

    it("answers an empty list for an order without payments", () => {
      expect(payments(completedOrder().id)).toEqual([]);
    });

    it("answers 404 for an unknown order", () => {
      const res = call("GET", "/service-orders/999999/payments");

      expect(res.status).toBe(404);
      expect(res.body).toEqual({ message: "Ordem de serviço não encontrada com id: 999999" });
    });

    it("needs a session", () => {
      expect(call("GET", "/service-orders/1/payments", { authorization: null }).status).toBe(401);
      expect(register(1, { amount: 1, method: "PIX" }, { authorization: null }).status).toBe(401);
    });
  });

  describe("roles", () => {
    let id: number;
    let paymentId: number;

    beforeEach(() => {
      id = completedOrder().id;
      paymentId = (register(id, { amount: 100, method: "PIX" }).body as Payment).id;
      makeMechanic();
    });

    it("refuses a mechanic registering a payment with 403", () => {
      const res = register(id, { amount: 10, method: "PIX" }, asOperator);

      expect(res.status).toBe(403);
      expect(res.body).toEqual({ message: "Você não tem permissão para acessar este recurso" });
      expect(payments(id).length).toBe(1);
    });

    it("refuses a mechanic reversing a payment with 403", () => {
      const res = reverse(id, paymentId, { reason: "Engano" }, asOperator);

      expect(res.status).toBe(403);
      expect(payments(id)[0].reversed).toBeFalse();
    });

    it("hides payments and payment fields from the mechanic", () => {
      expect(call("GET", `/service-orders/${id}/payments`, asOperator).status).toBe(403);
      expect(getOrder(id, asOperator)).toEqual(
        jasmine.objectContaining({ paymentStatus: null, paidAmount: null, remainingAmount: null }),
      );
    });

    it("answers a malformed body before the permission, like the API", () => {
      expect(register(id, {}, asOperator).status).toBe(400);
    });
  });

  describe("payment status filter", () => {
    const list = (params: Record<string, string>) =>
      (call("GET", "/service-orders", { params: { size: "100000", ...params } }).body as {
        content: OrderView[];
        totalElements: number;
      }).content;

    it("keeps only payable orders with the status", () => {
      const unpaid = list({ paymentStatus: "UNPAID" });
      const partial = list({ paymentStatus: "PARTIAL" });
      const paid = list({ paymentStatus: "PAID" });

      expect(unpaid.length).toBeGreaterThan(0);
      expect(partial.length).toBeGreaterThan(0);
      expect(paid.length).toBeGreaterThan(0);
      expect(unpaid.every((o) => ["COMPLETED", "OPEN", "IN_PROGRESS", "WAITING_PARTS"].includes(o.status ?? "") && o.paymentStatus === "UNPAID")).toBeTrue();
      expect(partial.every((o) => ["COMPLETED", "OPEN", "IN_PROGRESS", "WAITING_PARTS"].includes(o.status ?? "") && o.paymentStatus === "PARTIAL")).toBeTrue();
      expect(paid.every((o) => ["COMPLETED", "OPEN", "IN_PROGRESS", "WAITING_PARTS"].includes(o.status ?? "") && o.paymentStatus === "PAID")).toBeTrue();
    });

    it("splits the completed orders between the three statuses", () => {
      const completed = list({ status: "COMPLETED" }).length;
      const sum =
        list({ paymentStatus: "UNPAID", status: "COMPLETED" }).length +
        list({ paymentStatus: "PARTIAL", status: "COMPLETED" }).length +
        list({ paymentStatus: "PAID", status: "COMPLETED" }).length;

      expect(sum).toBe(completed);
    });

    it("combines with the status and the search", () => {
      const { id } = completedOrder();

      expect(list({ paymentStatus: "UNPAID", status: "COMPLETED" }).some((o) => o.id === id)).toBeTrue();
      expect(list({ paymentStatus: "UNPAID", status: "OPEN" })).toEqual([]);
      expect(list({ paymentStatus: "UNPAID", search: String(id) }).map((o) => o.id)).toEqual([id]);
    });

    it("follows a payment through the statuses", () => {
      const { id } = completedOrder();
      const ids = (status: string) => list({ paymentStatus: status }).map((o) => o.id);

      expect(ids("UNPAID")).toContain(id);
      const paymentId = (register(id, { amount: 100, method: "PIX" }).body as Payment).id;
      expect(ids("PARTIAL")).toContain(id);
      expect(ids("UNPAID")).not.toContain(id);
      register(id, { amount: 200, method: "PIX" });
      expect(ids("PAID")).toContain(id);
      reverse(id, paymentId);
      expect(ids("PARTIAL")).toContain(id);
    });

    it("pages the filtered result", () => {
      const page = call("GET", "/service-orders", {
        params: { paymentStatus: "PAID", size: "5", page: "0" },
      }).body as { content: OrderView[]; totalElements: number };

      expect(page.content.length).toBe(5);
      expect(page.totalElements).toBe(list({ paymentStatus: "PAID" }).length);
    });

    it("ignores an empty value and refuses an unknown one", () => {
      expect(list({ paymentStatus: "" }).length).toBe(list({}).length);
      const res = call("GET", "/service-orders", { params: { paymentStatus: "DONE" } });

      expect(res.status).toBe(400);
      expect(res.body).toEqual({ message: MALFORMED });
    });
  });

  describe("cost and margin", () => {
    const orderWithCosts = (): OrderView =>
      completedOrder([
        { type: "SERVICE", description: "Mão de obra", quantity: 1, unitPrice: 100 },
        { type: "PART", productId: 1, description: "Óleo", quantity: 2, unitPrice: 54.9 },
        { type: "PART", productId: 11, description: "Lâmpada", quantity: 1, unitPrice: 21.5 },
        { type: "PART", description: "Peça avulsa", quantity: 1, unitPrice: 10 },
      ]);

    it("shows the item costs, the order cost and the margin to an admin", () => {
      const order = orderWithCosts();

      expect(order.items.map((i) => [i.unitCost, i.totalCost, i.costStatus])).toEqual([
        [null, null, "NOT_APPLICABLE"],
        [32, 64, "KNOWN"],
        [null, null, "UNKNOWN"],
        [null, null, "NOT_APPLICABLE"],
      ]);
      expect(order.costAmount).toBe(64);
      expect(order.marginAmount).toBeCloseTo(order.totalAmount - 64, 2);
      expect(order.unknownCostItems).toBe(1);
    });

    it("sends null in every cost field to an operator", () => {
      const { id } = orderWithCosts();

      const order = getOrder(id, asOperator);

      expect(order.costAmount).toBeNull();
      expect(order.marginAmount).toBeNull();
      expect(order.unknownCostItems).toBeNull();
      expect(
        order.items.every((i) => i.unitCost === null && i.totalCost === null && i.costStatus === null),
      ).toBeTrue();
    });

    it("hides the cost for an operator in the list and in the vehicle history too", () => {
      orderWithCosts();

      const list = call("GET", "/service-orders", { ...asOperator, params: { size: "3" } }).body as {
        content: OrderView[];
      };
      const history = call("GET", "/service-orders/vehicle/1", {
        ...asOperator,
        params: { size: "100000" },
      }).body as { content: OrderView[] };

      expect(list.content.every((o) => o.costAmount === null && o.marginAmount === null)).toBeTrue();
      expect(history.content.every((o) => o.unknownCostItems === null)).toBeTrue();
    });

    it("hides the cost from an operator in the response of every action", () => {
      const created = call("POST", "/service-orders", {
        ...asOperator,
        body: {
          clientId: 1,
          vehicleId: 1,
          items: [{ type: "PART", productId: 1, description: "Óleo", quantity: 1, unitPrice: 54.9 }],
        },
      }).body as OrderView;
      const approved = call("POST", `/service-orders/${created.id}/approval`, asOperator).body as OrderView;
      const started = call("PATCH", `/service-orders/${created.id}/status`, {
        ...asOperator,
        body: { status: "IN_PROGRESS" },
      }).body as OrderView;

      [created, approved, started].forEach((order) => {
        expect(order.costAmount).toBeNull();
        expect(order.items[0].unitCost).toBeNull();
      });
    });

    it("keeps the cost of the moment when the product cost changes later", () => {
      const { id } = completedOrder([
        { type: "PART", productId: 1, description: "Óleo", quantity: 1, unitPrice: 54.9 },
      ]);
      const product = call("GET", "/products/1").body as Record<string, unknown>;
      call("PUT", "/products/1", { body: { ...product, costPrice: 50 } });

      expect(getOrder(id).items[0].unitCost).toBe(32);

      const next = completedOrder([
        { type: "PART", productId: 1, description: "Óleo", quantity: 1, unitPrice: 54.9 },
      ]);
      expect(next.items[0].unitCost).toBe(50);
    });

    it("records the cost on a quote too", () => {
      const quote = call("POST", "/service-orders", {
        body: {
          clientId: 1,
          vehicleId: 1,
          items: [{ type: "PART", productId: 1, description: "Óleo", quantity: 3, unitPrice: 54.9 }],
        },
      }).body as OrderView;

      expect(quote.items[0]).toEqual(
        jasmine.objectContaining({ unitCost: 32, totalCost: 96, costStatus: "KNOWN" }),
      );
      expect(quote.costAmount).toBe(96);
    });

    it("is consistent with the revenue report", () => {
      const today = new Date();
      const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
      const params = { startDate: day, endDate: day };
      const before = call("GET", "/reports/revenue", { params }).body as {
        costAmount: number;
        itemsWithUnknownCost: number;
      };

      orderWithCosts();

      const after = call("GET", "/reports/revenue", { params }).body as typeof before;
      expect(after.costAmount - before.costAmount).toBeCloseTo(64, 2);
      expect(after.itemsWithUnknownCost - before.itemsWithUnknownCost).toBe(1);
    });
  });

  it("restores the seeded payments on reset", () => {
    const { id } = completedOrder();
    register(id, { amount: 10, method: "PIX" });
    backend.reset();

    expect(call("GET", `/service-orders/${id}/payments`).status).toBe(404);
    expect(
      (call("GET", "/service-orders", { params: { paymentStatus: "PAID", size: "1" } }).body as {
        totalElements: number;
      }).totalElements,
    ).toBeGreaterThan(0);
  });
});
