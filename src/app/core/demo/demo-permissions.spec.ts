import { DemoBackend, DemoRequest } from "./demo-backend";
import { DEMO_ACCOUNTS } from "./demo-data";

describe("DemoBackend permissions", () => {
  let backend: DemoBackend;

  const ADMIN = "Bearer demo-token-1";
  const OPERATOR = "Bearer demo-token-2";
  const MECHANIC = "Bearer demo-token-3";
  const FORBIDDEN = "Você não tem permissão para acessar este recurso";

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

  beforeEach(() => {
    backend = new DemoBackend();
  });

  describe("seeded payments", () => {
    it("never attributes a payment to a mechanic", () => {
      const orders = call(ADMIN, "GET", "/service-orders", {
        params: { status: "COMPLETED", size: "100000" },
      }).body as { content: { id: number }[] };
      const payments = orders.content.flatMap(
        (order) =>
          call(ADMIN, "GET", `/service-orders/${order.id}/payments`).body as {
            userName: string;
            reversedByUserName: string | null;
          }[],
      );

      expect(payments.length).toBeGreaterThan(0);
      expect(
        payments.every(
          (p) => !p.userName.includes("Mecânico") && !(p.reversedByUserName ?? "").includes("Mecânico"),
        ),
      ).toBeTrue();
    });
  });

  describe("demo accounts", () => {
    it("lets every advertised account log in", () => {
      DEMO_ACCOUNTS.forEach((account) => {
        const res = call("", "POST", "/auth/login", {
          body: { email: account.email, password: account.password },
          authorization: null,
        });
        expect(res.status).withContext(account.label).toBe(200);
      });
    });

    it("logs the mechanic in with the mechanic role", () => {
      const res = call("", "POST", "/auth/login", {
        body: { email: "mecanico@suaoficina.example", password: "demo123" },
        authorization: null,
      });
      expect((res.body as { user: { role: string } }).user.role).toBe("MECANICO");
    });

    it("never opens seeded orders as a mechanic", () => {
      const orders = call(ADMIN, "GET", "/service-orders", {
        params: { size: "100000" },
      }).body as { content: { userId: number }[] };
      expect(orders.content.some((order) => order.userId === 3 || order.userId === 4)).toBeFalse();
    });
  });

  describe("users", () => {
    it("keeps the user administration to admins", () => {
      expect(call(ADMIN, "GET", "/users").status).toBe(200);
      [OPERATOR, MECHANIC].forEach((token) => {
        const res = call(token, "GET", "/users");
        expect(res.status).toBe(403);
        expect(res.body).toEqual({ message: FORBIDDEN });
        expect(call(token, "GET", "/users/1").status).toBe(403);
        expect(call(token, "POST", "/users", { body: {} }).status).toBe(403);
        expect(call(token, "PATCH", "/users/1/toggle-status").status).toBe(403);
        expect(call(token, "PATCH", "/users/1/password", { body: { password: "abcdef" } }).status).toBe(403);
      });
    });

    it("lets a mechanic read and edit only their own profile", () => {
      const mine = call(MECHANIC, "GET", "/users/me");
      expect(mine.status).toBe(200);
      expect((mine.body as { role: string }).role).toBe("MECANICO");

      const edited = call(MECHANIC, "PUT", "/users/me", {
        body: { name: "Mecânico Renomeado", email: "mecanico@suaoficina.example" },
      });
      expect((edited.body as { name: string }).name).toBe("Mecânico Renomeado");
    });
  });

  describe("read only modules for a mechanic", () => {
    const readable = [ "/vehicles", "/categories", "/products", "/service-orders"];

    it("lets a mechanic read every module", () => {
      readable.forEach((path) => {
        expect(call(MECHANIC, "GET", path).status).withContext(path).toBe(200);
      });
      expect(call(MECHANIC, "GET", "/vehicles/revision-due").status).toBe(200);
      expect(call(MECHANIC, "GET", "/products/1/stock/history").status).toBe(200);
      expect(call(MECHANIC, "GET", "/products/low-stock").status).toBe(200);
    });

    it("refuses every write with 403", () => {
      const writes: [string, string][] = [
        ["POST", "/clients"],
        ["PUT", "/clients/1"],
        ["PATCH", "/clients/1/toggle-status"],
        ["POST", "/vehicles"],
        ["PUT", "/vehicles/1"],
        ["PATCH", "/vehicles/1/toggle-status"],
        ["POST", "/categories"],
        ["PUT", "/categories/1"],
        ["PATCH", "/categories/1/toggle-status"],
        ["POST", "/products"],
        ["PUT", "/products/1"],
        ["PATCH", "/products/1/toggle-status"],
        ["POST", "/products/1/stock"],
      ];
      writes.forEach(([method, path]) => {
        const res = call(MECHANIC, method, path, { body: { type: "IN", quantity: 1 } });
        expect(res.status).withContext(`${method} ${path}`).toBe(403);
        expect(res.body).toEqual({ message: FORBIDDEN });
      });
    });

    it("keeps the writes open to an operator", () => {
      const res = call(OPERATOR, "POST", "/products/1/stock", {
        body: { type: "IN", quantity: 1 },
      });
      expect(res.status).toBe(201);
      expect(call(OPERATOR, "PATCH", "/clients/1/toggle-status").status).toBe(200);
    });

    it("does not change anything when a mechanic tries to write", () => {
      const before = call(ADMIN, "GET", "/clients/1").body;
      call(MECHANIC, "PUT", "/clients/1", { body: { name: "Invasor" } });
      expect(call(ADMIN, "GET", "/clients/1").body).toEqual(before);
    });
  });

  it("blocks personal data and payment endpoints for a mechanic", () => {
    for (const path of ["/clients", "/clients/1", "/clients/count", "/vehicles/client/1", "/service-orders/1/payments"]) {
      expect(call(MECHANIC, "GET", path)).toEqual({ status: 403, body: { message: FORBIDDEN } });
    }
    expect(call(MECHANIC, "GET", "/service-orders", { params: { paymentStatus: "PAID" } }).status).toBe(403);
  });

  it("returns only the client identity and no payment values for a mechanic", () => {
    const orders = call(MECHANIC, "GET", "/service-orders").body as { content: Record<string, unknown>[] };
    const order = orders.content[0];
    const vehicle = call(MECHANIC, "GET", "/vehicles/1").body as Record<string, unknown>;
    const detail = call(MECHANIC, "GET", `/service-orders/${order["id"]}`).body as Record<string, unknown>;
    for (const row of [order, detail, vehicle]) {
      expect(row["clientName"]).toBeTruthy();
      expect(row["clientId"]).toBeTruthy();
      for (const field of ["clientPhone", "clientEmail", "clientDocument", "clientDocumentNumber", "clientAddress", "clientNotes"]) {
        expect(field in row).toBeFalse();
      }
    }
    for (const row of [order, detail]) {
      expect(row).toEqual(jasmine.objectContaining({ paymentStatus: null, paidAmount: null, remainingAmount: null }));
    }
  });

  it("omits revision contact data for a mechanic", () => {
    const page = call(MECHANIC, "GET", "/vehicles/revision-due").body as { content: Record<string, unknown>[] };
    expect(page.content.length).toBeGreaterThan(0);
    for (const revision of page.content) {
      expect(revision["clientName"]).toBeTruthy();
      expect("clientPhone" in revision).toBeFalse();
    }
  });

  describe("product cost", () => {
    const hasCost = (body: unknown) =>
      (body as { costPrice?: number | null }).costPrice != null;

    it("returns the cost price to admins and operators", () => {
      expect(hasCost(call(ADMIN, "GET", "/products/1").body)).toBeTrue();
      expect(hasCost(call(OPERATOR, "GET", "/products/1").body)).toBeTrue();
    });

    it("hides the cost price from a mechanic in every product endpoint", () => {
      expect(hasCost(call(MECHANIC, "GET", "/products/1").body)).toBeFalse();
      const list = call(MECHANIC, "GET", "/products").body as {
        content: { costPrice?: number | null; salePrice: number }[];
      };
      expect(list.content.length).toBeGreaterThan(0);
      expect(list.content.every((product) => product.costPrice == null)).toBeTrue();
      expect(list.content.every((product) => product.salePrice > 0)).toBeTrue();

      const lowStock = call(MECHANIC, "GET", "/products/low-stock").body as {
        costPrice?: number | null;
      }[];
      expect(lowStock.every((product) => product.costPrice == null)).toBeTrue();
      expect(hasCost(call(MECHANIC, "GET", "/products/barcode/7890000000001").body)).toBeFalse();
    });

    it("keeps the stock history of a mechanic intact", () => {
      const history = call(MECHANIC, "GET", "/products/1/stock/history").body as {
        content: { type: string; quantity: number }[];
      };
      expect(history.content.length).toBeGreaterThan(0);
      expect(history.content[0].type).toBeDefined();
    });
  });

  describe("revenue report", () => {
    it("is still admin only", () => {
      const params = { startDate: "2026-01-01", endDate: "2026-01-31" };
      expect(call(ADMIN, "GET", "/reports/revenue", { params }).status).toBe(200);
      expect(call(OPERATOR, "GET", "/reports/revenue", { params }).status).toBe(403);
      expect(call(MECHANIC, "GET", "/reports/revenue", { params }).status).toBe(403);
    });
  });
});
