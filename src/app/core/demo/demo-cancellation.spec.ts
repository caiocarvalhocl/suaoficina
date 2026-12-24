import { DemoBackend, DemoRequest } from "./demo-backend";
import {
  assertCancellable,
  cancellationReasonOf,
  cancellationViewOf,
  closePendingRequest,
  denialReasonOf,
  matchesCancellationFilter,
  openRequest,
  seedCancellationRequests,
  validateCancellationReason,
  validateDenialReason,
} from "./demo-cancellation";
import type { DemoUser } from "./demo-data";
import type { ServiceOrder } from "../services/service-order.service";

interface OrderView {
  id: number;
  status: string;
  responsibleId: number | null;
  cancellationRequestPending: boolean;
  cancellationRequestReason: string | null;
  cancellationRequestedByUserName: string | null;
  cancellationRequestedAt: string | null;
  items: { id: number }[];
}

interface RequestView {
  id: number;
  serviceOrderId: number;
  reason: string;
  status: string;
  requestedByUserId: number;
  requestedByUserName: string;
  decidedByUserId: number | null;
  decidedByUserName: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
}

describe("DemoBackend cancellation requests", () => {
  let backend: DemoBackend;

  const ADMIN = "Bearer demo-token-1";
  const OPERATOR = "Bearer demo-token-2";
  const MECHANIC = "Bearer demo-token-3";
  const OTHER_MECHANIC = "Bearer demo-token-4";
  const FORBIDDEN = "Você não tem permissão para acessar este recurso";
  const NOT_RESPONSIBLE = "Apenas o mecânico responsável pode alterar esta OS";
  const ALREADY_PENDING = "Já existe uma solicitação de cancelamento pendente para esta OS";
  const NOTHING_PENDING = "Não há solicitação de cancelamento pendente para esta OS";

  const call = (
    authorization: string,
    method: string,
    path: string,
    options: Partial<DemoRequest> = {},
  ) =>
    backend.handle({
      method,
      path,
      params: {},
      body: undefined,
      authorization,
      ...options,
    });

  const getOrder = (id: number): OrderView =>
    call(ADMIN, "GET", `/service-orders/${id}`).body as OrderView;

  const listOrders = (params: Record<string, string> = {}) =>
    call(ADMIN, "GET", "/service-orders", { params: { size: "100000", ...params } }).body as {
      content: OrderView[];
      totalElements: number;
    };

  const history = (id: number, token = ADMIN) =>
    call(token, "GET", `/service-orders/${id}/cancellation-requests`).body as RequestView[];

  const addPart = (id: number) =>
    call(ADMIN, "POST", `/service-orders/${id}/items`, {
      body: { type: "PART", productId: 1, description: "Óleo", quantity: 2, unitPrice: 50 },
    });

  const createOrder = (responsibleId: number | null = 3): OrderView =>
    call(ADMIN, "POST", "/service-orders", {
      body: { clientId: 1, vehicleId: 1, responsibleId },
    }).body as OrderView;

  const openOrder = (responsibleId = 3): OrderView => {
    const order = createOrder(responsibleId);
    addPart(order.id);
    call(ADMIN, "POST", `/service-orders/${order.id}/approval`);
    return getOrder(order.id);
  };

  const requestCancellation = (id: number, reason: unknown = "Cliente desistiu", token = MECHANIC) =>
    call(token, "POST", `/service-orders/${id}/cancellation-requests`, { body: { reason } });

  const approve = (id: number, token = ADMIN) =>
    call(token, "POST", `/service-orders/${id}/cancellation-requests/approval`);

  const deny = (id: number, body?: unknown, token = ADMIN) =>
    call(token, "POST", `/service-orders/${id}/cancellation-requests/denial`, { body });

  const stockOf = (productId: number): number =>
    (call(ADMIN, "GET", `/products/${productId}`).body as { stockQuantity: number }).stockQuantity;

  beforeEach(() => {
    backend = new DemoBackend();
  });

  describe("seed", () => {
    it("starts with one pending request of the demo mechanic", () => {
      const pending = listOrders({ cancellationRequested: "true" });

      expect(pending.totalElements).toBe(1);
      const order = pending.content[0];
      expect(order.responsibleId).toBe(3);
      expect(order.cancellationRequestPending).toBeTrue();
      expect(order.cancellationRequestReason).toBeTruthy();
      expect(order.cancellationRequestedByUserName).toBe("Mecânico Demo");
      expect(order.cancellationRequestedAt).toBeTruthy();
      expect(["OPEN", "IN_PROGRESS", "WAITING_PARTS"]).toContain(order.status);
    });

    it("exposes the seeded request in the order history", () => {
      const [order] = listOrders({ cancellationRequested: "true" }).content;

      const requests = history(order.id);

      expect(requests.length).toBe(1);
      expect(requests[0].status).toBe("PENDING");
      expect(requests[0].decidedByUserId).toBeNull();
    });

    it("keeps the orders without a request flagged as not pending", () => {
      const others = listOrders({ cancellationRequested: "false" });

      expect(others.content.every((order) => order.cancellationRequestPending === false)).toBeTrue();
      expect(others.content.every((order) => order.cancellationRequestReason === null)).toBeTrue();
      expect(others.totalElements + 1).toBe(listOrders().totalElements);
    });

    it("lets the mechanic see the seeded request", () => {
      const [order] = listOrders({ cancellationRequested: "true" }).content;
      const response = call(MECHANIC, "GET", `/service-orders/${order.id}`);

      expect((response.body as OrderView).cancellationRequestPending).toBeTrue();
    });
  });

  describe("requesting", () => {
    it("lets the responsible mechanic request the cancellation", () => {
      const order = openOrder();

      const response = requestCancellation(order.id, "  Cliente desistiu  ");

      expect(response.status).toBe(201);
      const body = response.body as OrderView;
      expect(body.status).toBe("OPEN");
      expect(body.cancellationRequestPending).toBeTrue();
      expect(body.cancellationRequestReason).toBe("Cliente desistiu");
      expect(body.cancellationRequestedByUserName).toBe("Mecânico Demo");
      expect(getOrder(order.id).cancellationRequestPending).toBeTrue();
    });

    it("does not touch the order or the stock", () => {
      const order = openOrder();
      const stock = stockOf(1);

      requestCancellation(order.id);

      expect(getOrder(order.id).status).toBe("OPEN");
      expect(stockOf(1)).toBe(stock);
    });

    it("accepts an order that is still a quote", () => {
      const order = createOrder(3);

      expect(requestCancellation(order.id).status).toBe(201);
    });

    for (const status of ["IN_PROGRESS", "WAITING_PARTS"]) {
      it(`accepts an order that is ${status}`, () => {
        const order = openOrder();
        call(ADMIN, "PATCH", `/service-orders/${order.id}/status`, {
          body: { status: "IN_PROGRESS" },
        });
        if (status === "WAITING_PARTS") {
          call(ADMIN, "PATCH", `/service-orders/${order.id}/status`, {
            body: { status: "WAITING_PARTS" },
          });
        }

        expect(requestCancellation(order.id).status).toBe(201);
      });
    }

    it("refuses an order that cannot be cancelled anymore", () => {
      const order = openOrder();
      call(ADMIN, "PATCH", `/service-orders/${order.id}/status`, { body: { status: "IN_PROGRESS" } });
      call(MECHANIC, "PATCH", `/service-orders/${order.id}/status`, { body: { status: "COMPLETED" } });

      const response = requestCancellation(order.id);

      expect(response.status).toBe(400);
      expect((response.body as { message: string }).message).toContain(
        "Só é possível solicitar o cancelamento de uma OS com status",
      );
    });

    it("refuses a second request while one is pending", () => {
      const order = openOrder();
      requestCancellation(order.id);

      const response = requestCancellation(order.id);

      expect(response.status).toBe(400);
      expect((response.body as { message: string }).message).toBe(ALREADY_PENDING);
      expect(history(order.id).length).toBe(1);
    });

    it("allows a new request after the previous one was denied", () => {
      const order = openOrder();
      requestCancellation(order.id);
      deny(order.id, { reason: "Ainda dá para consertar" });

      expect(requestCancellation(order.id, "Cliente insiste").status).toBe(201);
      expect(history(order.id).map((r) => r.status)).toEqual(["DENIED", "PENDING"]);
    });

    it("forbids a mechanic that is not the responsible", () => {
      const order = openOrder(3);

      const response = requestCancellation(order.id, "x", OTHER_MECHANIC);

      expect(response.status).toBe(403);
      expect((response.body as { message: string }).message).toBe(NOT_RESPONSIBLE);
    });

    it("forbids a mechanic on an order without responsible", () => {
      const order = createOrder(null);

      expect(requestCancellation(order.id).status).toBe(403);
    });

    it("validates the reason", () => {
      const order = openOrder();

      const blank = requestCancellation(order.id, "   ");
      const missing = call(MECHANIC, "POST", `/service-orders/${order.id}/cancellation-requests`, {
        body: {},
      });
      const long = requestCancellation(order.id, "x".repeat(256));

      expect(blank.status).toBe(400);
      expect((blank.body as { errors: Record<string, string> }).errors["reason"]).toBe(
        "Motivo do cancelamento é obrigatório",
      );
      expect(missing.status).toBe(400);
      expect(long.status).toBe(400);
      expect((long.body as { errors: Record<string, string> }).errors["reason"]).toBe(
        "Motivo do cancelamento deve ter no máximo 255 caracteres",
      );
      expect(requestCancellation(order.id, "x".repeat(255)).status).toBe(201);
    });

    it("answers 404 for an unknown order", () => {
      expect(requestCancellation(9999).status).toBe(404);
    });

    it("requires a session", () => {
      const order = openOrder();

      const response = call("", "POST", `/service-orders/${order.id}/cancellation-requests`, {
        authorization: null,
        body: { reason: "x" },
      });

      expect(response.status).toBe(401);
    });
  });

  describe("history", () => {
    it("lists the requests oldest first with who decided", () => {
      const order = openOrder();
      requestCancellation(order.id, "Primeira");
      deny(order.id, { reason: "Não" });
      requestCancellation(order.id, "Segunda");
      approve(order.id, OPERATOR);

      const requests = history(order.id);

      expect(requests.map((r) => r.reason)).toEqual(["Primeira", "Segunda"]);
      expect(requests[0]).toEqual(
        jasmine.objectContaining({
          status: "DENIED",
          decidedByUserId: 1,
          decidedByUserName: "Administrador Demo",
          decisionReason: "Não",
          requestedByUserId: 3,
        }),
      );
      expect(requests[1]).toEqual(
        jasmine.objectContaining({
          status: "APPROVED",
          decidedByUserId: 2,
          decisionReason: null,
        }),
      );
    });

    it("is readable by a mechanic", () => {
      const order = openOrder();
      requestCancellation(order.id);

      expect(history(order.id, OTHER_MECHANIC).length).toBe(1);
    });

    it("answers 404 for an unknown order", () => {
      expect(call(ADMIN, "GET", "/service-orders/9999/cancellation-requests").status).toBe(404);
    });
  });

  describe("approving", () => {
    it("cancels the order, returns the stock and records the decision", () => {
      const order = openOrder();
      const stockAfterApproval = stockOf(1);
      requestCancellation(order.id);

      const response = approve(order.id);

      expect(response.status).toBe(200);
      const body = response.body as OrderView;
      expect(body.status).toBe("CANCELLED");
      expect(body.cancellationRequestPending).toBeFalse();
      expect(stockOf(1)).toBe(stockAfterApproval + 2);
      const [request] = history(order.id);
      expect(request.status).toBe("APPROVED");
      expect(request.decidedByUserName).toBe("Administrador Demo");
      expect(request.decidedAt).toBeTruthy();
    });

    it("does not return stock for a quote", () => {
      const order = createOrder(3);
      addPart(order.id);
      const stock = stockOf(1);
      requestCancellation(order.id);

      approve(order.id);

      expect(getOrder(order.id).status).toBe("CANCELLED");
      expect(stockOf(1)).toBe(stock);
    });

    it("is allowed to the operator", () => {
      const order = openOrder();
      requestCancellation(order.id);

      expect(approve(order.id, OPERATOR).status).toBe(200);
    });

    it("is forbidden to a mechanic", () => {
      const order = openOrder();
      requestCancellation(order.id);

      const response = approve(order.id, MECHANIC);

      expect(response.status).toBe(403);
      expect((response.body as { message: string }).message).toBe(FORBIDDEN);
      expect(getOrder(order.id).status).toBe("OPEN");
    });

    it("needs a pending request", () => {
      const order = openOrder();

      const response = approve(order.id);

      expect(response.status).toBe(400);
      expect((response.body as { message: string }).message).toBe(NOTHING_PENDING);
    });

    it("answers 404 for an unknown order", () => {
      expect(approve(9999).status).toBe(404);
    });
  });

  describe("denying", () => {
    it("keeps the order untouched and records the trimmed reason", () => {
      const order = openOrder();
      requestCancellation(order.id);

      const response = deny(order.id, { reason: "  Peça já instalada " });

      expect(response.status).toBe(200);
      const body = response.body as OrderView;
      expect(body.status).toBe("OPEN");
      expect(body.cancellationRequestPending).toBeFalse();
      const [request] = history(order.id);
      expect(request.status).toBe("DENIED");
      expect(request.decisionReason).toBe("Peça já instalada");
      expect(request.decidedByUserName).toBe("Administrador Demo");
    });

    it("accepts no body and stores a blank reason as empty", () => {
      const first = openOrder();
      const second = openOrder();
      requestCancellation(first.id);
      requestCancellation(second.id);

      expect(deny(first.id).status).toBe(200);
      expect(deny(second.id, { reason: "   " }).status).toBe(200);

      expect(history(first.id)[0].decisionReason).toBeNull();
      expect(history(second.id)[0].decisionReason).toBeNull();
    });

    it("refuses a reason longer than 255 characters", () => {
      const order = openOrder();
      requestCancellation(order.id);

      const response = deny(order.id, { reason: "x".repeat(256) });

      expect(response.status).toBe(400);
      expect((response.body as { errors: Record<string, string> }).errors["reason"]).toBe(
        "Motivo da negativa deve ter no máximo 255 caracteres",
      );
      expect(getOrder(order.id).cancellationRequestPending).toBeTrue();
    });

    it("is forbidden to a mechanic", () => {
      const order = openOrder();
      requestCancellation(order.id);

      expect(deny(order.id, undefined, MECHANIC).status).toBe(403);
      expect(getOrder(order.id).cancellationRequestPending).toBeTrue();
    });

    it("needs a pending request", () => {
      const order = openOrder();

      const response = deny(order.id);

      expect(response.status).toBe(400);
      expect((response.body as { message: string }).message).toBe(NOTHING_PENDING);
    });
  });

  describe("pending requests while the order moves on", () => {
    const patch = (id: number, status: string, token = ADMIN) =>
      call(token, "PATCH", `/service-orders/${id}/status`, { body: { status } });

    it("stays pending when the order starts or waits for parts", () => {
      const order = openOrder();
      requestCancellation(order.id);

      patch(order.id, "IN_PROGRESS");
      patch(order.id, "WAITING_PARTS");

      expect(getOrder(order.id).cancellationRequestPending).toBeTrue();
    });

    it("is closed automatically when staff cancel the order", () => {
      const order = openOrder();
      requestCancellation(order.id);

      patch(order.id, "CANCELLED");

      const [request] = history(order.id);
      expect(request.status).toBe("DENIED");
      expect(request.decidedByUserId).toBeNull();
      expect(request.decidedByUserName).toBeNull();
      expect(request.decidedAt).toBeTruthy();
      expect(request.decisionReason).toBe("Encerrada automaticamente: a OS foi cancelada");
      expect(getOrder(order.id).cancellationRequestPending).toBeFalse();
    });

    it("is closed automatically when the order is completed", () => {
      const order = openOrder();
      patch(order.id, "IN_PROGRESS");
      requestCancellation(order.id);

      patch(order.id, "COMPLETED", MECHANIC);

      const [request] = history(order.id);
      expect(request.status).toBe("DENIED");
      expect(request.decisionReason).toBe("Encerrada automaticamente: a OS foi concluída");
    });

    it("is closed automatically when the quote is rejected", () => {
      const order = createOrder(3);
      requestCancellation(order.id);

      call(ADMIN, "POST", `/service-orders/${order.id}/rejection`, { body: { reason: "Caro" } });

      const [request] = history(order.id);
      expect(request.status).toBe("DENIED");
      expect(request.decisionReason).toBe(
        "Encerrada automaticamente: o orçamento da OS foi recusado",
      );
    });

    it("stays pending when the quote is approved", () => {
      const order = createOrder(3);
      addPart(order.id);
      requestCancellation(order.id);

      call(ADMIN, "POST", `/service-orders/${order.id}/approval`);

      expect(getOrder(order.id).cancellationRequestPending).toBeTrue();
    });

    it("still refuses the direct cancellation to the mechanic", () => {
      const order = openOrder();

      const response = patch(order.id, "CANCELLED", MECHANIC);

      expect(response.status).toBe(403);
    });
  });

  describe("list filter", () => {
    it("separates the orders with and without a pending request", () => {
      const order = openOrder();
      requestCancellation(order.id);
      const total = listOrders().totalElements;

      const pending = listOrders({ cancellationRequested: "true" });
      const others = listOrders({ cancellationRequested: "false" });

      expect(pending.content.map((o) => o.id)).toContain(order.id);
      expect(others.content.map((o) => o.id)).not.toContain(order.id);
      expect(pending.totalElements + others.totalElements).toBe(total);
    });

    it("ignores an unknown value", () => {
      expect(listOrders({ cancellationRequested: "maybe" }).totalElements).toBe(
        listOrders().totalElements,
      );
    });

    it("combines with the responsible filter", () => {
      const filtered = listOrders({ cancellationRequested: "true", responsibleId: "4" });

      expect(filtered.totalElements).toBe(0);
    });
  });

  describe("helpers", () => {
    const mechanic = { id: 3, name: "Mecânico Demo" } as DemoUser;

    it("reads and validates the reason", () => {
      expect(cancellationReasonOf({ reason: "  oi " })).toBe("oi");
      expect(cancellationReasonOf({ reason: 5 })).toBe("");
      expect(cancellationReasonOf(null)).toBe("");
      expect(validateCancellationReason({})).toEqual({ reason: "Motivo do cancelamento é obrigatório" });
      expect(validateCancellationReason({ reason: "ok" })).toEqual({});
      expect(validateDenialReason(null)).toEqual({});
      expect(validateDenialReason({ reason: "x".repeat(256) })).toEqual({
        reason: "Motivo da negativa deve ter no máximo 255 caracteres",
      });
      expect(denialReasonOf({ reason: " " })).toBeNull();
      expect(denialReasonOf({ reason: " a " })).toBe("a");
    });

    it("tells which statuses can be cancelled", () => {
      expect(() => assertCancellable("OPEN")).not.toThrow();
      expect(() => assertCancellable("COMPLETED")).toThrow();
      expect(() => assertCancellable(undefined)).toThrow();
    });

    it("builds the view of an order without a pending request", () => {
      expect(cancellationViewOf([], 1)).toEqual({
        cancellationRequestPending: false,
        cancellationRequestReason: null,
        cancellationRequestedByUserName: null,
        cancellationRequestedAt: null,
      });
    });

    it("only closes a request that is still pending", () => {
      const request = openRequest(1, { id: 7 }, "x", mechanic, "2026-01-01T10:00:00Z");
      closePendingRequest([request], 7, "cancelled", "2026-01-02T10:00:00Z");
      const closedAt = request.decidedAt;

      closePendingRequest([request], 7, "completed", "2026-01-03T10:00:00Z");

      expect(request.decisionReason).toBe("Encerrada automaticamente: a OS foi cancelada");
      expect(request.decidedAt).toBe(closedAt);
      closePendingRequest([request], 8, "completed", "2026-01-03T10:00:00Z");
      expect(matchesCancellationFilter([request], 7, "true")).toBeFalse();
      expect(matchesCancellationFilter([request], 7, "false")).toBeTrue();
    });

    it("seeds nothing without a mechanic or a matching order", () => {
      const order = { id: 1, status: "OPEN", responsibleId: 3 } as ServiceOrder;
      expect(seedCancellationRequests([order], [])).toEqual([]);
      expect(seedCancellationRequests([{ ...order, status: "COMPLETED" }], [mechanic])).toEqual([]);
      expect(seedCancellationRequests([{ ...order, responsibleId: 4 }], [mechanic])).toEqual([]);
      expect(seedCancellationRequests([order], [mechanic], 5)[0].id).toBe(5);
    });
  });
});
