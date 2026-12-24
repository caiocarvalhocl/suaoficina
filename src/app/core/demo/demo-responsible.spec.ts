import { DemoBackend, DemoRequest } from "./demo-backend";

interface OrderView {
  id: number;
  status: string;
  responsibleId: number | null;
  responsibleName: string | null;
  items: { id: number }[];
}

describe("DemoBackend responsible mechanic", () => {
  let backend: DemoBackend;

  const ADMIN = "Bearer demo-token-1";
  const OPERATOR = "Bearer demo-token-2";
  const MECHANIC = "Bearer demo-token-3";
  const OTHER_MECHANIC = "Bearer demo-token-4";
  const NOT_RESPONSIBLE = "Apenas o mecânico responsável pode alterar esta OS";
  const CANNOT_CANCEL =
    "O mecânico não pode cancelar a OS diretamente; solicite o cancelamento informando o motivo";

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

  const createOrder = (responsibleId?: number | null, token = ADMIN): OrderView =>
    call(token, "POST", "/service-orders", {
      body: { clientId: 1, vehicleId: 1, responsibleId },
    }).body as OrderView;

  const addService = (id: number, token = ADMIN) =>
    call(token, "POST", `/service-orders/${id}/items`, {
      body: { type: "SERVICE", description: "Mão de obra", quantity: 1, unitPrice: 80 },
    });

  const openOrder = (responsibleId: number): OrderView => {
    const order = createOrder(responsibleId);
    addService(order.id);
    call(ADMIN, "POST", `/service-orders/${order.id}/approval`);
    return call(ADMIN, "GET", `/service-orders/${order.id}`).body as OrderView;
  };

  const getOrder = (id: number): OrderView =>
    call(ADMIN, "GET", `/service-orders/${id}`).body as OrderView;

  beforeEach(() => {
    backend = new DemoBackend();
  });

  describe("mechanics lookup", () => {
    const mechanics = (token = ADMIN) =>
      call(token, "GET", "/users/mechanics").body as { id: number; name: string }[];

    it("lists only the id and the name of the active mechanics ordered by name", () => {
      expect(mechanics()).toEqual([
        { id: 4, name: "Mecânico Auxiliar" },
        { id: 3, name: "Mecânico Demo" },
      ]);
    });

    it("is open to every logged user", () => {
      [ADMIN, OPERATOR, MECHANIC].forEach((token) => {
        expect(call(token, "GET", "/users/mechanics").status).toBe(200);
      });
    });

    it("leaves out a deactivated mechanic and includes a new one", () => {
      call(ADMIN, "PATCH", "/users/4/toggle-status");
      call(ADMIN, "POST", "/users", {
        body: { name: "Aaron Mecânico", email: "aaron@suaoficina.example", password: "demo123", role: "MECANICO" },
      });

      expect(mechanics().map((m) => m.name)).toEqual(["Aaron Mecânico", "Mecânico Demo"]);
    });

    it("requires a session", () => {
      expect(call("", "GET", "/users/mechanics", { authorization: null }).status).toBe(401);
    });
  });

  describe("seeded orders", () => {
    const list = (params: Record<string, string> = {}) =>
      (call(ADMIN, "GET", "/service-orders", { params: { size: "100000", ...params } }).body as {
        content: OrderView[];
        totalElements: number;
      });

    it("carries the responsible id and name, or null", () => {
      const { content } = list();
      const withResponsible = content.filter((order) => order.responsibleId != null);
      expect(withResponsible.length).toBeGreaterThan(0);
      expect(
        withResponsible.every((order) => ["Mecânico Demo", "Mecânico Auxiliar"].includes(order.responsibleName ?? "")),
      ).toBeTrue();
      expect(
        content.some((order) => order.responsibleId === null && order.responsibleName === null),
      ).toBeTrue();
    });

    it("gives every demo mechanic an order that is still being worked on", () => {
      const worked = ["OPEN", "IN_PROGRESS", "WAITING_PARTS"];
      [3, 4].forEach((mechanicId) => {
        const orders = list({ responsibleId: String(mechanicId) }).content;
        expect(orders.some((order) => worked.includes(order.status))).toBeTrue();
      });
    });

    it("assigns every order that is being worked on to a mechanic", () => {
      const worked = list().content.filter((o) => ["OPEN", "IN_PROGRESS", "WAITING_PARTS"].includes(o.status));
      expect(worked.every((order) => order.responsibleId != null)).toBeTrue();
    });

    it("filters the list by responsible", () => {
      const all = list();
      const mine = list({ responsibleId: "3" });
      expect(mine.totalElements).toBeGreaterThan(0);
      expect(mine.totalElements).toBeLessThan(all.totalElements);
      expect(mine.content.every((order) => order.responsibleId === 3)).toBeTrue();
    });

    it("combines the responsible filter with the status", () => {
      const filtered = list({ responsibleId: "3", status: "COMPLETED" });
      expect(filtered.content.every((o) => o.responsibleId === 3 && o.status === "COMPLETED")).toBeTrue();
    });

    it("finds nothing for a responsible without orders", () => {
      expect(list({ responsibleId: "99" }).totalElements).toBe(0);
    });
  });

  describe("choosing the responsible", () => {
    it("opens an order without responsible by default", () => {
      const order = createOrder();
      expect(order.responsibleId).toBeNull();
      expect(order.responsibleName).toBeNull();
    });

    it("opens an order with a mechanic as responsible", () => {
      const order = createOrder(3);
      expect(order.responsibleId).toBe(3);
      expect(order.responsibleName).toBe("Mecânico Demo");
      expect(getOrder(order.id).responsibleName).toBe("Mecânico Demo");
    });

    it("lets an operator choose the responsible", () => {
      expect(createOrder(4, OPERATOR).responsibleId).toBe(4);
    });

    it("rejects a user that does not exist", () => {
      const res = call(ADMIN, "POST", "/service-orders", {
        body: { clientId: 1, vehicleId: 1, responsibleId: 99 },
      });
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ message: "Responsável não encontrado com id: 99" });
    });

    it("rejects a user that is not a mechanic", () => {
      [1, 2].forEach((userId) => {
        const res = call(ADMIN, "POST", "/service-orders", {
          body: { clientId: 1, vehicleId: 1, responsibleId: userId },
        });
        expect(res.status).toBe(400);
        expect(res.body).toEqual({
          message: "O responsável deve ser um usuário com perfil de mecânico",
        });
      });
    });

    it("rejects an inactive mechanic", () => {
      call(ADMIN, "PATCH", "/users/4/toggle-status");
      const res = call(ADMIN, "POST", "/service-orders", {
        body: { clientId: 1, vehicleId: 1, responsibleId: 4 },
      });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        message: "Não é possível indicar um mecânico inativo como responsável",
      });
    });

    it("does not create the order when the responsible is refused", () => {
      const before = (call(ADMIN, "GET", "/service-orders").body as { totalElements: number }).totalElements;
      call(ADMIN, "POST", "/service-orders", {
        body: { clientId: 1, vehicleId: 1, responsibleId: 2 },
      });
      const after = (call(ADMIN, "GET", "/service-orders").body as { totalElements: number }).totalElements;
      expect(after).toBe(before);
    });

    it("replaces the responsible when the order is updated", () => {
      const order = createOrder(3);
      const res = call(ADMIN, "PUT", `/service-orders/${order.id}`, {
        body: { clientId: 1, vehicleId: 1, responsibleId: 4 },
      });
      expect((res.body as OrderView).responsibleId).toBe(4);
      expect(getOrder(order.id).responsibleName).toBe("Mecânico Auxiliar");
    });

    it("clears the responsible when the update leaves it empty", () => {
      const order = createOrder(3);
      call(ADMIN, "PUT", `/service-orders/${order.id}`, {
        body: { clientId: 1, vehicleId: 1 },
      });
      expect(getOrder(order.id).responsibleId).toBeNull();

      const again = createOrder(3);
      call(ADMIN, "PUT", `/service-orders/${again.id}`, {
        body: { clientId: 1, vehicleId: 1, responsibleId: null },
      });
      expect(getOrder(again.id).responsibleName).toBeNull();
    });

    it("keeps a responsible that was deactivated since, but refuses to choose it again", () => {
      const order = createOrder(4);
      call(ADMIN, "PATCH", "/users/4/toggle-status");

      const kept = call(ADMIN, "PUT", `/service-orders/${order.id}`, {
        body: { clientId: 1, vehicleId: 1, responsibleId: 4, notes: "ainda do mesmo mecânico" },
      });
      expect(kept.status).toBe(200);
      expect((kept.body as OrderView).responsibleId).toBe(4);

      const other = createOrder();
      const refused = call(ADMIN, "PUT", `/service-orders/${other.id}`, {
        body: { clientId: 1, vehicleId: 1, responsibleId: 4 },
      });
      expect(refused.status).toBe(400);
    });

    it("keeps the responsible when only the status changes", () => {
      const order = openOrder(3);
      call(ADMIN, "PATCH", `/service-orders/${order.id}/status`, { body: { status: "IN_PROGRESS" } });
      expect(getOrder(order.id).responsibleId).toBe(3);
    });

    it("does not change the order when the update names an invalid responsible", () => {
      const order = createOrder(3);
      const res = call(ADMIN, "PUT", `/service-orders/${order.id}`, {
        body: { clientId: 1, vehicleId: 1, responsibleId: 2, notes: "nova" },
      });
      expect(res.status).toBe(400);
      const stored = getOrder(order.id) as OrderView & { notes?: string };
      expect(stored.responsibleId).toBe(3);
      expect(stored.notes).not.toBe("nova");
    });
  });

  describe("mechanic permissions on orders", () => {
    it("lets a mechanic read every order and the list", () => {
      const order = createOrder(4);
      expect(call(MECHANIC, "GET", `/service-orders/${order.id}`).status).toBe(200);
      expect(call(MECHANIC, "GET", "/service-orders").status).toBe(200);
      expect(call(MECHANIC, "GET", `/service-orders/${order.id}/decisions`).status).toBe(200);
      expect(call(MECHANIC, "GET", "/service-orders/count", { params: { status: "OPEN" } }).status).toBe(200);
    });

    it("refuses to open or edit an order", () => {
      const order = createOrder(3);
      const created = call(MECHANIC, "POST", "/service-orders", { body: { clientId: 1, vehicleId: 1 } });
      const updated = call(MECHANIC, "PUT", `/service-orders/${order.id}`, {
        body: { clientId: 1, vehicleId: 1, responsibleId: 3, notes: "x" },
      });
      expect(created.status).toBe(403);
      expect(created.body).toEqual({ message: "Você não tem permissão para acessar este recurso" });
      expect(updated.status).toBe(403);
      expect(updated.body).toEqual({ message: "O mecânico só pode editar o defeito relatado e o nível de combustível" });
    });

    it("never lets a mechanic assign the responsible", () => {
      const order = createOrder(null);
      const res = call(MECHANIC, "PUT", `/service-orders/${order.id}`, {
        body: { clientId: 1, vehicleId: 1, responsibleId: 3 },
      });
      expect(res.status).toBe(403);
      expect(getOrder(order.id).responsibleId).toBeNull();
    });

    it("refuses to approve or reject a quote, even as the responsible", () => {
      const quote = createOrder(3);
      addService(quote.id);
      ["approval", "rejection"].forEach((action) => {
        const res = call(MECHANIC, "POST", `/service-orders/${quote.id}/${action}`);
        expect(res.status).toBe(403);
      });
      expect(getOrder(quote.id).status).toBe("QUOTE");
    });

    it("forces the catalog sale price for the responsible mechanic", () => {
      const order = createOrder(3);
      const product = call(ADMIN, "GET", "/products/1").body as { salePrice: number };
      const response = call(MECHANIC, "POST", `/service-orders/${order.id}/items`, {
        body: { type: "PART", productId: 1, description: "Peca", quantity: 2, unitPrice: 1 },
      });
      expect(response.status).toBe(201);
      expect((response.body as { items: { unitPrice: number; totalPrice: number }[] }).items).toContain(jasmine.objectContaining({ unitPrice: product.salePrice, totalPrice: 2 * product.salePrice }));
    });

    it("keeps manual part and service prices editable and staff catalog prices unchanged", () => {
      const order = createOrder(3);
      for (const [token, type, productId] of [[MECHANIC, "PART", undefined], [MECHANIC, "SERVICE", undefined], [OPERATOR, "PART", 1]] as const) {
        const response = call(token, "POST", `/service-orders/${order.id}/items`, {
          body: { type, productId, description: "Item", quantity: 2, unitPrice: 7 },
        });
        expect(response.status).toBe(201);
        const items = (response.body as { items: { unitPrice: number; totalPrice: number }[] }).items;
        expect(items[items.length - 1]).toEqual(jasmine.objectContaining({ unitPrice: 7, totalPrice: 14 }));
      }
    });

    it("lets the responsible add and remove items", () => {
      const order = createOrder(3);
      const added = addService(order.id, MECHANIC);
      expect(added.status).toBe(201);
      const [item] = (added.body as OrderView).items;

      const removed = call(MECHANIC, "DELETE", `/service-orders/${order.id}/items/${item.id}`);
      expect(removed.status).toBe(200);
      expect((removed.body as OrderView).items).toEqual([]);
    });

    it("refuses items from a mechanic who is not the responsible", () => {
      const order = createOrder(3);
      const added = addService(order.id, OTHER_MECHANIC);
      expect(added.status).toBe(403);
      expect(added.body).toEqual({ message: NOT_RESPONSIBLE });

      const item = (addService(order.id).body as OrderView).items[0];
      const removed = call(OTHER_MECHANIC, "DELETE", `/service-orders/${order.id}/items/${item.id}`);
      expect(removed.status).toBe(403);
      expect(getOrder(order.id).items.length).toBe(1);
    });

    it("refuses items on an order without responsible", () => {
      const order = createOrder(null);
      const res = addService(order.id, MECHANIC);
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ message: NOT_RESPONSIBLE });
    });

    it("lets the responsible move the order through the allowed statuses", () => {
      const order = openOrder(3);
      const started = call(MECHANIC, "PATCH", `/service-orders/${order.id}/status`, {
        body: { status: "IN_PROGRESS" },
      });
      expect((started.body as OrderView).status).toBe("IN_PROGRESS");

      const completed = call(MECHANIC, "PATCH", `/service-orders/${order.id}/status`, {
        body: { status: "COMPLETED" },
      });
      expect((completed.body as OrderView).status).toBe("COMPLETED");
    });

    it("applies the usual transition table to the responsible", () => {
      const order = openOrder(3);
      const res = call(MECHANIC, "PATCH", `/service-orders/${order.id}/status`, {
        body: { status: "COMPLETED" },
      });
      expect(res.status).toBe(400);
    });

    it("refuses a status change from a mechanic who is not the responsible", () => {
      const order = openOrder(3);
      const res = call(OTHER_MECHANIC, "PATCH", `/service-orders/${order.id}/status`, {
        body: { status: "IN_PROGRESS" },
      });
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ message: NOT_RESPONSIBLE });
      expect(getOrder(order.id).status).toBe("OPEN");
    });

    it("never lets a mechanic cancel directly, not even the responsible", () => {
      const order = openOrder(3);
      const res = call(MECHANIC, "PATCH", `/service-orders/${order.id}/status`, {
        body: { status: "CANCELLED" },
      });
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ message: CANNOT_CANCEL });
      expect(getOrder(order.id).status).toBe("OPEN");
    });

    it("checks the responsible before telling that a mechanic cannot cancel", () => {
      const order = openOrder(3);
      const res = call(OTHER_MECHANIC, "PATCH", `/service-orders/${order.id}/status`, {
        body: { status: "CANCELLED" },
      });
      expect(res.body).toEqual({ message: NOT_RESPONSIBLE });
    });

    it("still lets admins and operators cancel directly", () => {
      const order = openOrder(3);
      const res = call(OPERATOR, "PATCH", `/service-orders/${order.id}/status`, {
        body: { status: "CANCELLED" },
      });
      expect((res.body as OrderView).status).toBe("CANCELLED");
    });

    it("adds a pending item when the responsible mechanic changes an approved order", () => {
      const order = openOrder(3);
      const res = addService(order.id, MECHANIC);
      expect(res.status).toBe(201);
      expect(res.body).toEqual(jasmine.objectContaining({ status: "OPEN", hasPendingAddendum: true }));
    });
  });
});
