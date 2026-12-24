import type { DashboardSummary } from "../services/dashboard.service";
import { DemoBackend, DemoRequest } from "./demo-backend";
import { isValidDocument } from "../../shared/utils/document.util";
import { Client } from "../services/client.service";
import { DEMO_CREDENTIALS, createDemoDatabase } from "./demo-data";

describe("DemoBackend", () => {
  let backend: DemoBackend;

  const call = (
    method: string,
    path: string,
    options: Partial<DemoRequest> = {},
  ) =>
    backend.handle({
      method,
      path,
      params: {},
      body: undefined,
      authorization: "Bearer demo-token-1",
      ...options,
    });

  const login = (email = DEMO_CREDENTIALS.email, password = DEMO_CREDENTIALS.password) =>
    call("POST", "/auth/login", { body: { email, password }, authorization: null });

  const session = (email = DEMO_CREDENTIALS.email) =>
    login(email).body as { token: string };

  it("enables two-factor authentication, consumes recovery codes and disables it", () => {
    expect(call("POST", "/auth/2fa/setup").status).toBe(200);
    expect(call("POST", "/auth/2fa/enable", { body: { code: "000000" } }).status).toBe(400);
    const enabled = call("POST", "/auth/2fa/enable", { body: { code: "123456" } });
    expect((enabled.body as { recoveryCodes: string[] }).recoveryCodes.length).toBe(10);
    expect(call("POST", "/auth/2fa/setup").status).toBe(409);
    const challenge = () => (login().body as { challengeToken: string }).challengeToken;
    const complete = (code: string) => call("POST", "/auth/login/2fa", { body: { challengeToken: challenge(), code } });
    expect(complete("ABCDE-FGHIJ").status).toBe(200);
    expect(complete("ABCDE-FGHIJ").status).toBe(401);
    expect(complete("123456").status).toBe(200);
    expect(call("POST", "/auth/2fa/disable", { body: { password: DEMO_CREDENTIALS.password, code: "123456" } }).status).toBe(204);
    expect(call("GET", "/users/me").status).toBe(401);
    expect(login().body).toEqual(jasmine.objectContaining({ token: jasmine.any(String) }));
  });

  it("restricts two-factor administration and audits resets", () => {
    expect(call("POST", "/auth/2fa/setup", { authorization: "Bearer demo-token-2" }).status).toBe(403);
    expect(call("GET", "/audit-events", { authorization: "Bearer demo-token-2" }).status).toBe(403);
    expect(call("POST", "/users/2/2fa/reset").status).toBe(409);
    backend["db"].users[1].twoFactorEnabled = true;
    expect(call("POST", "/users/2/2fa/reset").status).toBe(204);
    expect(call("GET", "/users/2").body).toEqual(jasmine.objectContaining({ twoFactorEnabled: false }));
    expect(call("GET", "/audit-events/types").body).toContain("TWO_FACTOR_RESET");
  });

  it("filters and paginates audit events for administrators", () => {
    const response = call("GET", "/audit-events", { params: { event: "LOGIN_SUCCESS", size: "2" } });
    const page = response.body as { content: { event: string }[]; totalElements: number };
    expect(page.content.length).toBe(2);
    expect(page.content.every(event => event.event === "LOGIN_SUCCESS")).toBeTrue();
    expect(page.totalElements).toBeGreaterThan(2);
    expect(call("GET", "/audit-events/types").body).toContain("LOGIN_SUCCESS");
    expect(call("GET", "/audit-events", { authorization: null }).status).toBe(401);
  });

  it("has valid documents for all seeded and simulated clients", () => {
    const clients = createDemoDatabase().clients;
    expect(clients.length).toBeGreaterThan(8);
    expect(clients.every((client) => isValidDocument(client.documentNumber ?? ""))).toBeTrue();
  });

  it("validates client documents on creation and update", () => {
    const invalid = { name: "Ana", documentNumber: "52998224726" };
    const created = call("POST", "/clients", { body: invalid });
    expect(created.status).toBe(400);
    expect(created.body).toEqual(jasmine.objectContaining({ message: "CPF ou CNPJ inválido" }));
    const valid = call("POST", "/clients", { body: { ...invalid, documentNumber: "52998224725" } });
    expect(valid.status).toBe(201);
    const id = (valid.body as Client).id;
    const updated = call("PUT", `/clients/${id}`, { body: invalid });
    expect(updated.status).toBe(400);
    expect(updated.body).toEqual(jasmine.objectContaining({ message: "CPF ou CNPJ inválido" }));
    expect(call("GET", `/clients/${id}`).body).toEqual(jasmine.objectContaining({ documentNumber: "529.982.247-25" }));
  });

  it("normalizes alphanumeric client documents and rejects duplicates on create and update", () => {
    const created = call("POST", "/clients", { body: { name: "Empresa", documentNumber: "12abc34501de35" } });
    expect(created.status).toBe(201);
    expect(created.body).toEqual(jasmine.objectContaining({ documentNumber: "12.ABC.345/01DE-35" }));
    const id = (created.body as Client).id;
    const duplicate = { name: "Outra", documentNumber: "12ABC34501DE35" };
    const conflict = call("POST", "/clients", { body: duplicate });
    expect(conflict.status).toBe(400);
    expect(conflict.body).toEqual({ message: "CNPJ já cadastrado em outro cliente" });
    expect(call("PUT", "/clients/1", { body: duplicate }).status).toBe(400);
    expect(call("PUT", `/clients/${id}`, { body: duplicate }).status).toBe(200);
    expect(call("PUT", `/clients/${id}`, { body: { ...duplicate, documentNumber: "12ABC34501DE3A" } }).status).toBe(400);
  });

  it("allows updating a legacy client without changing its invalid document", () => {
    backend["db"].clients[0].documentNumber = "12345678900";
    const response = call("PUT", "/clients/1", { body: { name: "Ana", documentNumber: "12345678900" } });
    expect(response.status).toBe(200);
    expect(response.body).toEqual(jasmine.objectContaining({ name: "Ana", documentNumber: "12345678900" }));
    expect(call("PUT", "/clients/1", { body: { name: "Ana", documentNumber: "12345678901" } }).status).toBe(400);
  });

  it("returns the CPF-specific duplication message", () => {
    const documentNumber = "11144477735";
    expect(call("POST", "/clients", { body: { name: "Primeiro", documentNumber } }).status).toBe(201);
    const duplicate = call("POST", "/clients", { body: { name: "Segundo", documentNumber } });
    expect(duplicate.status).toBe(400);
    expect(duplicate.body).toEqual({ message: "CPF já cadastrado em outro cliente" });
  });

  interface Order {
    id: number;
    status: string;
    notes?: string;
    approvedAt?: string | null;
    approvedByUserId?: number | null;
    approvedByUserName?: string | null;
    approvedTotal?: number | null;
    totalAmount: number;
    servicesAmount: number;
    partsAmount: number;
    completedAt?: string;
    hasPendingAddendum?: boolean;
    pendingAddendumTotal?: number;
    items: { id: number; productId?: number; productName?: string; pendingApproval?: boolean }[];
  }

  interface Decision {
    decision: string;
    scope: string;
    serviceOrderId: number;
    decidedByUserId: number;
    decidedByUserName: string;
    totalAmount: number;
    reason: string | null;
  }

  interface Movement {
    type: string;
    reason?: string;
  }

  const createOrder = (body: Record<string, unknown> = {}): Order =>
    call("POST", "/service-orders", {
      body: { clientId: 1, vehicleId: 1, ...body },
    }).body as Order;

  const getOrder = (id: number): Order =>
    call("GET", `/service-orders/${id}`).body as Order;

  const changeStatus = (id: number, status: string) =>
    call("PATCH", `/service-orders/${id}/status`, { body: { status } });

  const addItem = (id: number, body: Record<string, unknown>) =>
    call("POST", `/service-orders/${id}/items`, { body });

  const partItem = (productId: number, quantity: number) => ({
    type: "PART",
    productId,
    description: "Peça",
    quantity,
    unitPrice: 54.9,
  });

  const approve = (id: number) => call("POST", `/service-orders/${id}/approval`);

  const reject = (id: number, body?: Record<string, unknown>) =>
    call("POST", `/service-orders/${id}/rejection`, { body });

  const decisions = (id: number): Decision[] =>
    call("GET", `/service-orders/${id}/decisions`).body as Decision[];

  const EDIT_MESSAGE = "Só é possível editar OS com status ORÇAMENTO, ABERTA ou EM ANDAMENTO";

  const orderCount = (): number =>
    (call("GET", "/service-orders").body as { totalElements: number }).totalElements;

  const stockOf = (productId: number): number =>
    (call("GET", `/products/${productId}`).body as { stockQuantity: number }).stockQuantity;

  const adjustStock = (productId: number, quantity: number): void => {
    call("POST", `/products/${productId}/stock`, {
      body: { type: "ADJUSTMENT", quantity },
    });
  };

  const movements = (productId: number) =>
    (call("GET", `/products/${productId}/stock/history`, { params: { size: "100000" } })
      .body as { content: Movement[] }).content;

  const movementCount = (productId: number): number => movements(productId).length;

  const lastMovement = (productId: number) => movements(productId)[0];

  beforeEach(() => {
    backend = new DemoBackend();
  });

  it("returns the dashboard summary with role-based visibility and bounded lists", () => {
    for (const userId of [1, 2, 3]) {
      const response = call("GET", "/dashboard/summary", { authorization: `Bearer demo-token-${userId}` });
      expect(response.status).toBe(200);
      const summary = response.body as DashboardSummary;
      const mechanic = userId === 3;
      expect(summary.clients === null).toBe(mechanic);
      expect(summary.vehicles === null).toBe(mechanic);
      expect(summary.revenue === null).toBe(userId !== 1);
      expect(summary.reversals === null).toBe(userId !== 1);
      expect(summary.cancellations === null).toBe(mechanic);
      expect(summary.recentOrders.length).toBeLessThanOrEqual(6);
      expect(summary.lowStockProducts.length).toBeLessThanOrEqual(10);
      expect(summary.revisions.size).toBe(10);
      const orders = backend["db"].orders.filter(order => !mechanic || order.responsibleId === userId);
      for (const status of ["QUOTE", "OPEN", "IN_PROGRESS", "WAITING_PARTS"] as const) {
        expect(summary.pendingCounts[status]).toBe(orders.filter(order => order.status === status).length);
      }
      expect(summary.recentOrders.every(order => !mechanic || order.responsibleId === userId)).toBeTrue();
      expect(summary.recentOrders.every(order => !("items" in order) && !("costAmount" in order))).toBeTrue();
      expect(summary.lowStockProducts.every(product => !("costPrice" in product))).toBeTrue();
    }
    expect(call("GET", "/dashboard/summary", { authorization: null }).status).toBe(401);
  });

  it("rejects notification resends without a delivery failure", () => {
    const id = backend["db"].orders[0].id;
    for (const userId of [1, 2]) {
      const authorization = `Bearer demo-token-${userId}`;
      const response = call("POST", `/service-orders/${id}/notifications/resend`, { authorization });
      expect(response.status).toBe(400);
      expect(response.body).toEqual({ message: "Nao ha falha de envio para reenviar" });
      expect(call("POST", "/service-orders/999999/notifications/resend", { authorization }).status).toBe(404);
    }
    expect(call("POST", `/service-orders/${id}/notifications/resend`, { authorization: "Bearer demo-token-3" }).status).toBe(403);
  });

  describe("auth", () => {
    it("logs in with the demo credentials", () => {
      const res = call("POST", "/auth/login", {
        body: DEMO_CREDENTIALS,
        authorization: null,
      });

      expect(res.status).toBe(200);
      const body = res.body as { token: string; user: Record<string, unknown> };
      expect(body.token).toContain("demo-token");
      expect(body.user["role"]).toBe("ADMIN");
      expect(body.user["password"]).toBeUndefined();
    });

    it("rejects invalid credentials", () => {
      const res = call("POST", "/auth/login", {
        body: { email: DEMO_CREDENTIALS.email, password: "wrong" },
        authorization: null,
      });

      expect(res.status).toBe(401);
    });

    it("renews the session from the refresh token", () => {
      const original = session();
      const res = call("POST", "/auth/refresh", {
        authorization: null,
      });

      expect(res.status).toBe(200);
      const body = res.body as { token: string };
      expect(body.token).not.toBe(original.token);
      expect(body).not.toEqual(jasmine.objectContaining({ refreshToken: jasmine.anything() }));
    });

    it("restores the simulated cookie across backend reloads", () => {
      backend = new DemoBackend(() => undefined, sessionStorage);
      try {
        session();
        backend = new DemoBackend(() => undefined, sessionStorage);
        expect(call("POST", "/auth/refresh", { authorization: null }).status).toBe(200);
        expect(call("POST", "/auth/logout").status).toBe(204);
        backend = new DemoBackend(() => undefined, sessionStorage);
        expect(call("POST", "/auth/refresh", { authorization: null }).status).toBe(401);
      } finally {
        backend.reset();
      }
    });

    it("rejects refresh without a session", () => {
      expect(call("POST", "/auth/refresh", { authorization: null }).status).toBe(401);
    });

    it("refuses to renew the session of an inactive user", () => {
      const original = session("operador@suaoficina.example");
      call("PATCH", "/users/2/toggle-status");

      const res = call("POST", "/auth/refresh", {
        authorization: null,
      });

      expect(res.status).toBe(401);
      call("PATCH", "/users/2/toggle-status");
      expect(call("GET", "/users/me", { authorization: `Bearer ${original.token}` }).status).toBe(401);
      expect(call("POST", "/auth/refresh", {}).status).toBe(401);
      expect(login("operador@suaoficina.example").status).toBe(200);
    });

    it("rejects the access token of an inactive user", () => {
      call("PATCH", "/users/2/toggle-status");

      const res = call("GET", "/clients", {
        authorization: "Bearer demo-token-2",
      });

      expect(res.status).toBe(401);
    });

    it("rejects expired refresh sessions", () => {
      const clock = spyOn(Date, "now").and.returnValue(1000000);
      session();
      clock.and.returnValue(1000000 + 7 * 86400000);
      const expired = call("POST", "/auth/refresh");
      expect(expired.status).toBe(401);
      expect(expired.body).toEqual({ message: "Token de renovação inválido ou expirado" });
    });

    it("logs out idempotently and clears the refresh session", () => {
      session();
      expect(call("POST", "/auth/logout").status).toBe(204);
      expect(call("POST", "/auth/logout").status).toBe(204);
      expect(call("POST", "/auth/refresh").status).toBe(401);
    });

    it("blocks the sixth attempt until the oldest failure expires", () => {
      jasmine.clock().install();
      try {
        jasmine.clock().mockDate(new Date());
        for (let attempt = 0; attempt < 5; attempt++) {
          expect(login(DEMO_CREDENTIALS.email.toUpperCase(), "wrong").status).toBe(401);
        }
        const blocked = login();
        expect(blocked.status).toBe(429);
        expect(blocked.headers?.["Retry-After"]).toBe("900");
        expect(blocked.body).toEqual({ message: "Muitas tentativas. Tente novamente em alguns minutos." });
        jasmine.clock().tick(900000);
        expect(login().status).toBe(200);
        for (let attempt = 0; attempt < 4; attempt++) expect(login(DEMO_CREDENTIALS.email, "wrong").status).toBe(401);
        expect(login().status).toBe(200);
        expect(login(DEMO_CREDENTIALS.email, "wrong").status).toBe(401);
        expect(login().status).toBe(200);
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it("validates admin password changes with the shared policy", () => {
      for (const password of ["short", " ".repeat(10), "é".repeat(40), "operador@suaoficina.example"]) {
        expect(call("PATCH", "/users/2/password", { body: { password } }).status).toBe(400);
      }
      expect(call("GET", "/users/me", { authorization: "Bearer demo-token-2" }).status).toBe(200);
    });

    it("requires the current password to change email and revokes sessions after success", () => {
      const original = session();
      const body = { name: "Admin", email: "new@example.com" };
      const missing = call("PUT", "/users/me", { body });
      expect(missing.status).toBe(400);
      expect(missing.body).toEqual({ message: "Informe a senha atual para alterar o e-mail" });
      const wrong = call("PUT", "/users/me", { body: { ...body, currentPassword: "wrong" } });
      expect(wrong.status).toBe(400);
      expect(wrong.body).toEqual({ message: "Senha atual incorreta" });
      const duplicate = call("PUT", "/users/me", { body: { ...body, email: "operador@suaoficina.example", currentPassword: DEMO_CREDENTIALS.password } });
      expect(duplicate.status).toBe(400);
      expect(duplicate.body).toEqual({ message: "E-mail já cadastrado para outro usuário" });
      expect(call("PUT", "/users/me", { body: { ...body, email: DEMO_CREDENTIALS.email } }).status).toBe(200);
      expect(call("GET", "/users/me", { authorization: `Bearer ${original.token}` }).status).toBe(200);
      expect(call("PUT", "/users/me", { body: { ...body, currentPassword: DEMO_CREDENTIALS.password } }).status).toBe(200);
      expect(call("GET", "/users/me", { authorization: `Bearer ${original.token}` }).status).toBe(401);
      expect(call("POST", "/auth/refresh", {}).status).toBe(401);
      expect(login(body.email).status).toBe(200);
    });

    it("returns 401 for protected routes without a token", () => {
      expect(call("GET", "/clients", { authorization: null }).status).toBe(401);
    });
  });

  describe("validation", () => {
    const validationBody = (res: { body: unknown }) =>
      res.body as { message: string; errors: Record<string, string> };

    it("answers 400 with the errors map when a client is invalid", () => {
      const res = call("POST", "/clients", { body: { name: "", email: "x" } });

      expect(res.status).toBe(400);
      expect(validationBody(res).message).toBe("Campos inválidos");
      expect(validationBody(res).errors).toEqual({
        name: "Nome é obrigatório",
        email: "E-mail inválido",
      });
    });

    it("answers 400 with the errors map when a vehicle is invalid", () => {
      const res = call("POST", "/vehicles", {
        body: { clientId: 1, licensePlate: "123", brand: "Honda", model: "CG" },
      });

      expect(res.status).toBe(400);
      expect(validationBody(res).errors).toEqual({
        licensePlate: "Formato de placa inválido. Use ABC-1234 ou ABC1D23",
      });
    });

    it("answers 400 with the errors map when a user is invalid", () => {
      const res = call("POST", "/users", {
        body: { name: "An", email: "ana@example.com" },
      });

      expect(res.status).toBe(400);
      expect(validationBody(res).errors).toEqual({
        name: "Nome deve ter entre 3 e 100 caracteres",
      });
    });

    it("validates updates as well", () => {
      const res = call("PUT", "/clients/1", { body: { name: " " } });

      expect(res.status).toBe(400);
      expect(validationBody(res).errors).toEqual({ name: "Nome é obrigatório" });
    });

    it("answers 400 with the errors map when the login is empty", () => {
      const res = call("POST", "/auth/login", {
        body: { email: "", password: "" },
        authorization: null,
      });

      expect(res.status).toBe(400);
      expect(validationBody(res).errors).toEqual({
        email: "E-mail é obrigatório",
        password: "Senha é obrigatória",
      });
    });

    it("keeps the generic message for business rule failures", () => {
      const body = {
        clientId: 1,
        licensePlate: "ZZZ9Z99",
        brand: "Honda",
        model: "CG",
      };

      const created = call("POST", "/vehicles", { body });
      const duplicate = call("POST", "/vehicles", { body });

      expect(created.status).toBe(201);
      expect(duplicate.status).toBe(400);
      expect(validationBody(duplicate).message).toBe("Placa já cadastrada");
      expect(validationBody(duplicate).errors).toBeUndefined();
    });
  });

  describe("clients", () => {
    it("paginates the list", () => {
      const res = call("GET", "/clients", { params: { page: "0", size: "3" } });
      const page = res.body as { content: unknown[]; totalElements: number; totalPages: number };

      expect(page.content.length).toBe(3);
      expect(page.totalElements).toBe(180);
      expect(page.totalPages).toBe(60);
    });

    it("filters by search term and active flag", () => {
      const search = call("GET", "/clients", { params: { search: "mariana" } });
      expect((search.body as { content: unknown[] }).content.length).toBe(1);

      const inactive = call("GET", "/clients", { params: { active: "false" } });
      const names = (inactive.body as { content: { name: string }[] }).content.map((c) => c.name);
      expect(names).toContain("Aline Barros");
    });

    it("creates, updates and toggles a client", () => {
      const created = call("POST", "/clients", {
        body: { name: "Novo Cliente", email: "novo@example.com" },
      });
      expect(created.status).toBe(201);
      const { id } = created.body as { id: number };

      const updated = call("PUT", `/clients/${id}`, { body: { name: "Renomeado" } });
      expect((updated.body as { name: string }).name).toBe("Renomeado");

      const toggled = call("PATCH", `/clients/${id}/toggle-status`);
      expect((toggled.body as { active: boolean }).active).toBeFalse();
    });

    it("rejects a duplicated e-mail", () => {
      const res = call("POST", "/clients", {
        body: { name: "Dup", email: "carlos.almeida@example.com" },
      });

      expect(res.status).toBe(400);
    });

    it("counts only active clients", () => {
      const active = call("GET", "/clients", { params: { active: "true" } });

      expect(call("GET", "/clients/count").body).toBe(
        (active.body as { totalElements: number }).totalElements,
      );
    });
  });

  describe("lookups", () => {
    it("finds a client beyond the first hundred by search term", () => {
      const last = call("GET", "/clients/180").body as { name: string };

      const res = call("GET", "/clients", {
        params: { page: "0", size: "20", search: last.name, active: "true" },
      });
      const names = (res.body as { content: { name: string }[] }).content.map((c) => c.name);

      expect(names).toContain(last.name);
    });

    it("finds a product by part of its name", () => {
      const first = call("GET", "/products/1").body as { name: string };

      const res = call("GET", "/products", {
        params: { page: "0", size: "20", search: first.name.slice(0, 4), active: "true" },
      });

      expect((res.body as { content: unknown[] }).content.length).toBeGreaterThan(0);
    });
  });

  describe("barcode lookup", () => {
    it("finds a product by its barcode", () => {
      const product = call("GET", "/products/1").body as { id: number; barcode: string };

      const res = call("GET", `/products/barcode/${product.barcode}`);

      expect(res.status).toBe(200);
      expect((res.body as { id: number }).id).toBe(product.id);
    });

    it("finds a product by an encoded barcode", () => {
      const product = call("GET", "/products/1").body as { id: number; barcode: string };

      const res = call("GET", `/products/barcode/${encodeURIComponent(product.barcode)}`);

      expect(res.status).toBe(200);
    });

    it("returns 404 for an unknown barcode", () => {
      expect(call("GET", "/products/barcode/0000").status).toBe(404);
    });

    it("still returns a product that was deactivated", () => {
      const product = call("GET", "/products/1").body as { barcode: string; active: boolean };
      if (product.active) call("PATCH", "/products/1/toggle-status");

      const res = call("GET", `/products/barcode/${product.barcode}`);

      expect((res.body as { active: boolean }).active).toBeFalse();
    });
  });

  describe("vehicles", () => {
    it("lists the vehicles of a client", () => {
      const res = call("GET", "/vehicles/client/1");

      expect((res.body as unknown[]).length).toBe(2);
    });

    it("hides inactive vehicles of a client unless asked", () => {
      call("PATCH", "/vehicles/1/toggle-status");

      const active = call("GET", "/vehicles/client/1");
      const all = call("GET", "/vehicles/client/1", {
        params: { includeInactive: "true" },
      });

      expect((active.body as unknown[]).length).toBe(1);
      expect((all.body as unknown[]).length).toBe(2);
    });

    it("rejects a duplicated license plate", () => {
      const res = call("POST", "/vehicles", {
        body: { clientId: 1, licensePlate: "abc1d23", brand: "X", model: "Y" },
      });

      expect(res.status).toBe(400);
    });
  });

  describe("users", () => {
    it("refuses to deactivate the own account", () => {
      const res = call("PATCH", "/users/1/toggle-status");

      expect(res.status).toBe(400);
      expect(res.body).toEqual({ message: "Você não pode ativar ou desativar a própria conta" });
      expect((call("GET", "/users/1").body as { active: boolean }).active).toBeTrue();
    });

    it("deactivates and reactivates another user", () => {
      const off = call("PATCH", "/users/2/toggle-status");
      const on = call("PATCH", "/users/2/toggle-status");

      expect((off.body as { active: boolean }).active).toBeFalse();
      expect((on.body as { active: boolean }).active).toBeTrue();
    });

    it("lets another admin deactivate the admin", () => {
      const created = call("POST", "/users", {
        body: { name: "Segundo Admin", email: "admin2@suaoficina.example", password: "demo123", role: "ADMIN" },
      }).body as { user: { id: number } };
      call("PATCH", `/users/${created.user.id}/password`, { body: { password: "admin-password" } });
      const login = call("POST", "/auth/login", { body: { email: "admin2@suaoficina.example", password: "admin-password" } }).body as { token: string };
      const res = call("PATCH", "/users/1/toggle-status", {
        authorization: `Bearer ${login.token}`,
      });

      expect((res.body as { active: boolean }).active).toBeFalse();
    });

    it("revokes the edited user's sessions when their email changes", () => {
      const original = session("operador@suaoficina.example");
      const edited = call("PUT", "/users/2", {
        body: { name: "Operador Editado", email: "new@example.com", role: "OPERADOR" },
      });
      expect(edited.status).toBe(200);
      expect(call("GET", "/users/me", { authorization: `Bearer ${original.token}` }).status).toBe(401);
      expect(call("POST", "/auth/refresh", {}).status).toBe(401);
      expect(login("new@example.com").status).toBe(200);
    });

    it("rejects duplicate emails and changing the logged-in admin's role", () => {
      const duplicate = call("PUT", "/users/2", {
        body: { name: "Operador", email: DEMO_CREDENTIALS.email, role: "OPERADOR" },
      });
      expect(duplicate.status).toBe(400);
      const ownRole = call("PUT", "/users/1", {
        body: { name: "Admin", email: DEMO_CREDENTIALS.email, role: "OPERADOR" },
      });
      expect(ownRole.status).toBe(400);
      expect(call("GET", "/users/me").status).toBe(200);
    });

    it("does not overwrite the password when a user is edited", () => {
      call("PUT", "/users/2", {
        body: { name: "Operador Editado", email: "operador@suaoficina.example", role: "OPERADOR", password: "" },
      });

      const login = call("POST", "/auth/login", {
        body: { email: "operador@suaoficina.example", password: "demo123" },
        authorization: null,
      });
      expect(login.status).toBe(200);
    });
  });

  describe("password change", () => {
    interface Session {
      token: string;
      type: string;
      expiresIn: number;
      user: { id: number; password?: string };
    }

    const operatorToken = "Bearer demo-token-2";

    const changeOwnPassword = (body: Record<string, unknown>, authorization = operatorToken) =>
      call("PATCH", "/users/me/password", { body, authorization });

    const validChange = { currentPassword: "demo123", newPassword: "nova-senha-123" };

    it("answers the change of the own password with a new session", () => {
      const res = changeOwnPassword(validChange);

      expect(res.status).toBe(200);
      const session = res.body as Session;
      expect(session.token).toBeTruthy();
      expect(session).not.toEqual(jasmine.objectContaining({ refreshToken: jasmine.anything() }));
      expect(session.type).toBe("Bearer");
      expect(session.expiresIn).toBeGreaterThan(0);
      expect(session.user.id).toBe(2);
      expect(session.user.password).toBeUndefined();
      expect(session.token).not.toBe("demo-token-2");
    });

    it("keeps the session of the new tokens working", () => {
      const session = changeOwnPassword(validChange).body as Session;

      const res = call("GET", "/users/me", { authorization: `Bearer ${session.token}` });

      expect(res.status).toBe(200);
    });

    it("renews the session from the new refresh token", () => {
      changeOwnPassword(validChange);

      const res = call("POST", "/auth/refresh", {
        authorization: null,
      });

      expect(res.status).toBe(200);
    });

    it("refuses the access token issued before the change", () => {
      changeOwnPassword(validChange);

      expect(call("GET", "/users/me", { authorization: operatorToken }).status).toBe(401);
    });

    it("renews the replacement session after the password changes", () => {
      session("operador@suaoficina.example");
      changeOwnPassword(validChange);
      expect(call("POST", "/auth/refresh").status).toBe(200);
    });

    it("does not affect the sessions of other users", () => {
      changeOwnPassword(validChange);

      expect(call("GET", "/users/me").status).toBe(200);
    });

    it("accepts the new password at login and refuses the old one", () => {
      changeOwnPassword(validChange);
      const login = (password: string) =>
        call("POST", "/auth/login", {
          body: { email: "operador@suaoficina.example", password },
          authorization: null,
        });

      expect(login("nova-senha-123").status).toBe(200);
      expect(login("demo123").status).toBe(401);
    });

    it("keeps changing the password with the tokens of the previous change", () => {
      const first = changeOwnPassword(validChange).body as Session;

      const second = changeOwnPassword(
        { currentPassword: "nova-senha-123", newPassword: "senhasenhasenha1" },
        `Bearer ${first.token}`,
      );

      expect(second.status).toBe(200);
      expect((second.body as Session).token).not.toBe(first.token);
      expect(call("GET", "/users/me", { authorization: `Bearer ${first.token}` }).status).toBe(401);
    });

    it("rejects a wrong current password and keeps the tokens valid", () => {
      session("operador@suaoficina.example");
      const res = changeOwnPassword({ currentPassword: "errada", newPassword: "nova-senha-123" });

      expect(res.status).toBe(400);
      expect(res.body).toEqual({ message: "Senha atual incorreta" });
      expect(call("GET", "/users/me", { authorization: operatorToken }).status).toBe(200);
      expect(
        call("POST", "/auth/refresh", { authorization: null })
          .status,
      ).toBe(200);
    });

    it("validates the new password length", () => {
      const res = changeOwnPassword({ currentPassword: "demo123", newPassword: "123" });

      expect(res.status).toBe(400);
      expect(res.body).toEqual(
        jasmine.objectContaining({
          errors: { newPassword: "A nova senha deve ter entre 10 e 72 caracteres" },
        }),
      );
      expect(call("GET", "/users/me", { authorization: operatorToken }).status).toBe(200);
    });

    it("requires both passwords", () => {
      const res = changeOwnPassword({});

      expect(res.status).toBe(400);
      expect(res.body).toEqual(
        jasmine.objectContaining({
          errors: {
            currentPassword: "A senha atual é obrigatória",
            newPassword: "A nova senha é obrigatória",
          },
        }),
      );
    });

    it("lets an admin set another password and ends only that user's sessions", () => {
      const res = call("PATCH", "/users/2/password", { body: { password: "definida-pelo-admin" } });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ message: "Senha alterada com sucesso" });
      expect(call("GET", "/users/me", { authorization: operatorToken }).status).toBe(401);
      expect(call("GET", "/users/me").status).toBe(200);
    });

    it("ends the own session of an admin who sets their own password through the admin endpoint", () => {
      call("PATCH", "/users/1/password", { body: { password: "definida-pelo-admin" } });

      expect(call("GET", "/users/me").status).toBe(401);
    });
  });

  describe("products and stock", () => {
    it("reports low stock products", () => {
      const res = call("GET", "/products/low-stock/count");

      expect((res.body as { count: number }).count).toBeGreaterThan(0);
    });

    describe("low stock on any date", () => {
      const lowStockCountOn = (date: Date): number => {
        jasmine.clock().mockDate(date);
        backend = new DemoBackend();
        return (call("GET", "/products/low-stock/count").body as { count: number }).count;
      };

      const datesFrom = (start: Date, days: number, step = 1): Date[] =>
        Array.from(
          { length: Math.ceil(days / step) },
          (_, index) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + index * step, 12),
        );

      beforeEach(() => jasmine.clock().install());

      afterEach(() => jasmine.clock().uninstall());

      it("finds low stock products on the dates that used to fail", () => {
        const dates = [
          new Date(2026, 11, 13, 12),
          new Date(2026, 11, 14, 12),
          new Date(2026, 11, 20, 12),
          new Date(2026, 11, 21, 12),
          new Date(2026, 11, 27, 12),
          new Date(2026, 11, 28, 12),
          new Date(2027, 0, 3, 12),
          new Date(2027, 0, 4, 12),
        ];

        for (const date of dates) {
          expect(lowStockCountOn(date)).withContext(date.toDateString()).toBeGreaterThan(0);
        }
      });

      it("finds low stock products on every day of a month", () => {
        for (const date of datesFrom(new Date(2026, 11, 1), 31)) {
          expect(lowStockCountOn(date)).withContext(date.toDateString()).toBeGreaterThan(0);
        }
      });

      it("finds low stock products on a weekly sweep over two years", () => {
        for (const date of datesFrom(new Date(2025, 0, 1), 731, 7)) {
          expect(lowStockCountOn(date)).withContext(date.toDateString()).toBeGreaterThan(0);
        }
      });

      it("keeps the stock history consistent with the stock on the dates that used to fail", () => {
        const list = <T>(path: string) =>
          (call("GET", path, { params: { size: "100000" } }).body as { content: T[] }).content;

        for (const date of datesFrom(new Date(2026, 11, 13), 22, 7)) {
          lowStockCountOn(date);
          for (const product of list<{ id: number; stockQuantity: number }>("/products")) {
            const history = list<{ previousQuantity: number; newQuantity: number }>(
              `/products/${product.id}/stock/history`,
            );
            const net = history.reduce((sum, m) => sum + m.newQuantity - m.previousQuantity, 0);
            expect(net).withContext(`${date.toDateString()} product ${product.id}`).toBe(product.stockQuantity);
          }
        }
      });
    });

    it("registers a stock entry and records the movement", () => {
      const before = (call("GET", "/products/1").body as { stockQuantity: number })
        .stockQuantity;

      const total = () =>
        (call("GET", "/products/1/stock/history").body as { totalElements: number })
          .totalElements;
      const movementsBefore = total();

      const res = call("POST", "/products/1/stock", {
        body: { type: "IN", quantity: 5, reason: "teste" },
      });
      expect(res.status).toBe(201);

      const after = (call("GET", "/products/1").body as { stockQuantity: number })
        .stockQuantity;
      expect(after).toBe(before + 5);

      expect(total()).toBe(movementsBefore + 1);
    });

    it("adjusts the stock to zero and records both balances", () => {
      const before = (call("GET", "/products/1").body as { stockQuantity: number })
        .stockQuantity;

      const res = call("POST", "/products/1/stock", {
        body: { type: "ADJUSTMENT", quantity: 0 },
      });

      expect(res.status).toBe(201);
      expect(res.body).toEqual(
        jasmine.objectContaining({ previousQuantity: before, newQuantity: 0 }),
      );
      expect(
        (call("GET", "/products/1").body as { stockQuantity: number }).stockQuantity,
      ).toBe(0);
    });

    it("refuses zero on entries and outputs", () => {
      for (const type of ["IN", "OUT"]) {
        const res = call("POST", "/products/1/stock", {
          body: { type, quantity: 0 },
        });

        expect(res.status).toBe(400);
      }
    });

    it("refuses a negative or missing quantity", () => {
      for (const quantity of [-1, null, undefined, "abc"]) {
        const res = call("POST", "/products/1/stock", {
          body: { type: "ADJUSTMENT", quantity },
        });

        expect(res.status).toBe(400);
      }
    });

    it("refuses an output larger than the stock", () => {
      const res = call("POST", "/products/1/stock", {
        body: { type: "OUT", quantity: 9999 },
      });

      expect(res.status).toBe(400);
    });
  });

  describe("service orders", () => {
    const SERVICE = { type: "SERVICE", description: "Revisão", quantity: 1, unitPrice: 100 };

    const quoteWithService = (body: Record<string, unknown> = {}): number =>
      createOrder({ items: [SERVICE], ...body }).id;

    const openOrder = (body: Record<string, unknown> = {}): number => {
      const id = quoteWithService(body);
      approve(id);
      return id;
    };

    const legacyOrder = (): Order => {
      const { content } = call("GET", "/service-orders", {
        params: { status: "OPEN", size: "100000" },
      }).body as { content: Order[] };
      return content.find((order) => !order.approvedAt) as Order;
    };

    it("filters by status and counts by status", () => {
      const list = call("GET", "/service-orders", { params: { status: "OPEN" } });
      const count = call("GET", "/service-orders/count", { params: { status: "OPEN" } });

      const total = (list.body as { totalElements: number }).totalElements;
      expect(total).toBeGreaterThan(0);
      expect((count.body as { count: number }).count).toBe(total);
    });

    it("filters and counts the quotes and the rejected orders", () => {
      const quote = quoteWithService();
      const rejected = quoteWithService();
      reject(rejected);

      const quotes = call("GET", "/service-orders", { params: { status: "QUOTE" } }).body as {
        content: Order[];
      };
      const rejections = call("GET", "/service-orders/count", {
        params: { status: "REJECTED" },
      }).body as { count: number };

      expect(quotes.content.map((order) => order.id)).toEqual([quote]);
      expect(rejections.count).toBe(1);
    });

    it("rejects orders with an inactive client or a vehicle belonging to another client", () => {
      expect(call("POST", "/service-orders", { body: { clientId: 8, vehicleId: 9 } }).body).toEqual({
        message: "Não é possível abrir uma OS para um cliente inativo",
      });
      expect(call("POST", "/service-orders", { body: { clientId: 2, vehicleId: 1 } }).body).toEqual({
        message: "O veículo não pertence ao cliente selecionado",
      });
    });

    it("rejects completion of an empty approved order", () => {
      const id = createOrder().id;
      approve(id);
      changeStatus(id, "IN_PROGRESS");
      expect(changeStatus(id, "COMPLETED").body).toEqual({ message: "Não é possível concluir uma OS sem itens" });
      expect(getOrder(id).status).toBe("IN_PROGRESS");
    });

    it("creates an order as a quote with no approval data", () => {
      const created = call("POST", "/service-orders", {
        body: { clientId: 1, vehicleId: 1 },
      });

      expect(created.status).toBe(201);
      expect(created.body).toEqual(
        jasmine.objectContaining({
          status: "QUOTE",
          approvedAt: null,
          approvedByUserId: null,
          approvedByUserName: null,
          approvedTotal: null,
        }),
      );
    });

    it("creates an order and recalculates totals when items change", () => {
      const created = call("POST", "/service-orders", {
        body: { clientId: 1, vehicleId: 1 },
      });
      const order = created.body as { id: number; clientName: string; totalAmount: number };
      expect(order.clientName).toBe("Carlos Almeida");
      expect(order.totalAmount).toBe(0);

      const withItem = call("POST", `/service-orders/${order.id}/items`, {
        body: { type: "SERVICE", description: "Revisão", quantity: 2, unitPrice: 100 },
      });
      const updated = withItem.body as {
        servicesAmount: number;
        totalAmount: number;
        items: { id: number }[];
      };
      expect(updated.servicesAmount).toBe(200);
      expect(updated.totalAmount).toBe(200);

      call("PUT", `/service-orders/${order.id}`, { body: { discountAmount: 0 } });
      const removed = call(
        "DELETE",
        `/service-orders/${order.id}/items/${updated.items[0].id}`,
      );
      expect((removed.body as { totalAmount: number }).totalAmount).toBe(0);
    });

    it("refuses a discount larger than the subtotal and keeps the order unchanged", () => {
      const id = quoteWithService();

      const update = call("PUT", `/service-orders/${id}`, { body: { discountAmount: 150 } });
      const item = getOrder(id).items[0].id;
      call("PUT", `/service-orders/${id}`, { body: { discountAmount: 100 } });
      const removal = call("DELETE", `/service-orders/${id}/items/${item}`);

      expect(update.status).toBe(400);
      expect(update.body).toEqual({
        message: "Desconto (R$ 150.00) não pode ser maior que o subtotal da OS (R$ 100.00)",
      });
      expect(removal.status).toBe(400);
      expect(removal.body).toEqual({
        message: "Desconto (R$ 100.00) não pode ser maior que o subtotal da OS (R$ 0.00)",
      });
      expect(getOrder(id).items.length).toBe(1);
    });

    it("rejects a discount with no items when the order is created", () => {
      const res = call("POST", "/service-orders", {
        body: { clientId: 1, vehicleId: 1, discountAmount: 30 },
      });

      expect(res.status).toBe(400);
      expect(res.body).toEqual({ message: "Desconto (R$ 30.00) não pode ser maior que o subtotal da OS (R$ 0.00)" });
    });

    it("refuses to update an empty order with a positive discount", () => {
      const id = createOrder().id;
      expect(call("PUT", `/service-orders/${id}`, { body: { discountAmount: 1 } }).status).toBe(400);
      expect(getOrder(id).totalAmount).toBe(0);
    });

    it("refuses to create an order whose discount is larger than its items", () => {
      const ordersBefore = orderCount();

      const res = call("POST", "/service-orders", {
        body: { clientId: 1, vehicleId: 1, discountAmount: 500, items: [SERVICE] },
      });

      expect(res.status).toBe(400);
      expect(orderCount()).toBe(ordersBefore);
    });

    it("lists the orders of a vehicle from the most recent to the oldest", () => {
      const vehicleId = 1;
      call("POST", "/service-orders", { body: { clientId: 1, vehicleId } });

      const res = call("GET", `/service-orders/vehicle/${vehicleId}`, {
        params: { size: "100000" },
      });
      const orders = (res.body as { content: { vehicleId: number; createdAt: string }[] })
        .content;
      const dates = orders.map((o) => o.createdAt);

      expect(orders.length).toBeGreaterThan(1);
      expect(orders.every((o) => o.vehicleId === vehicleId)).toBeTrue();
      expect(dates).toEqual([...dates].sort().reverse());
    });

    it("changes the status and stamps completion", () => {
      const id = openOrder();
      changeStatus(id, "IN_PROGRESS");

      const res = changeStatus(id, "COMPLETED");
      const order = res.body as Order;

      expect(res.status).toBe(200);
      expect(order.status).toBe("COMPLETED");
      expect(order.completedAt).toBeDefined();
    });

    it("defaults the item quantity to one", () => {
      const { id } = createOrder();

      const res = call("POST", `/service-orders/${id}/items`, {
        body: { type: "SERVICE", description: "Revisão", unitPrice: 80 },
      });

      expect((res.body as Order).servicesAmount).toBe(80);
    });

    describe("stock of a quote", () => {
      const PRODUCT = 1;

      beforeEach(() => adjustStock(PRODUCT, 10));

      it("does not take stock when a part is added", () => {
        const { id } = createOrder();
        const movements = movementCount(PRODUCT);

        const res = addItem(id, partItem(PRODUCT, 3));

        const order = res.body as Order;
        expect(res.status).toBe(201);
        expect(stockOf(PRODUCT)).toBe(10);
        expect(movementCount(PRODUCT)).toBe(movements);
        expect(order.status).toBe("QUOTE");
        expect(order.items[0]).toEqual(
          jasmine.objectContaining({ productId: PRODUCT, productName: "Óleo Motul 10W40 1L" }),
        );
        expect(order.partsAmount).toBe(3 * 54.9);
      });

      it("does not take stock of the parts sent when the order is created", () => {
        const res = call("POST", "/service-orders", {
          body: { clientId: 1, vehicleId: 1, items: [partItem(PRODUCT, 4)] },
        });

        expect(res.status).toBe(201);
        expect((res.body as Order).status).toBe("QUOTE");
        expect(stockOf(PRODUCT)).toBe(10);
      });

      it("accepts a part larger than the stock", () => {
        const { id } = createOrder();

        const res = addItem(id, partItem(PRODUCT, 11));

        expect(res.status).toBe(201);
        expect(stockOf(PRODUCT)).toBe(10);
      });

      it("rejects an inactive or unknown product", () => {
        const { id } = createOrder();
        call("PATCH", `/products/${PRODUCT}/toggle-status`);

        const inactive = addItem(id, partItem(PRODUCT, 1));
        const unknown = addItem(id, partItem(9999, 1));

        expect(inactive.status).toBe(400);
        expect(inactive.body).toEqual({ message: "Produto inativo" });
        expect(unknown.status).toBe(404);
        expect(unknown.body).toEqual({ message: "Produto não encontrado com id: 9999" });
        expect(getOrder(id).items.length).toBe(0);
      });

      it("does not touch the stock for services or for parts without a product", () => {
        const { id } = createOrder();
        const movements = movementCount(PRODUCT);

        addItem(id, { type: "SERVICE", description: "Mão de obra", quantity: 1, unitPrice: 50, productId: PRODUCT });
        const res = addItem(id, { type: "PART", description: "Peça avulsa", quantity: 2, unitPrice: 10 });

        const items = (res.body as Order).items;
        expect(stockOf(PRODUCT)).toBe(10);
        expect(movementCount(PRODUCT)).toBe(movements);
        expect(items.every((item) => item.productId === undefined)).toBeTrue();
      });

      it("does not move the stock when an item is removed", () => {
        const { id } = createOrder();
        const item = (addItem(id, partItem(PRODUCT, 3)).body as Order).items[0];
        const movements = movementCount(PRODUCT);

        const res = call("DELETE", `/service-orders/${id}/items/${item.id}`);

        expect(res.status).toBe(200);
        expect(stockOf(PRODUCT)).toBe(10);
        expect(movementCount(PRODUCT)).toBe(movements);
      });

      it("returns not found when the item does not exist", () => {
        const { id } = createOrder();

        const res = call("DELETE", `/service-orders/${id}/items/999999`);

        expect(res.status).toBe(404);
        expect(res.body).toEqual({
          message: "Item da ordem de serviço não encontrado com id: 999999",
        });
      });

      it("does not move the stock when the quote is cancelled and keeps its items", () => {
        const { id } = createOrder();
        addItem(id, partItem(PRODUCT, 2));
        const movements = movementCount(PRODUCT);

        const res = changeStatus(id, "CANCELLED");

        const order = res.body as Order;
        expect(order.status).toBe("CANCELLED");
        expect(order.items.length).toBe(1);
        expect(stockOf(PRODUCT)).toBe(10);
        expect(movementCount(PRODUCT)).toBe(movements);
      });

      it("keeps the manual output message aligned with the order rules", () => {
        const res = call("POST", `/products/${PRODUCT}/stock`, {
          body: { type: "OUT", quantity: 11 },
        });

        expect(res.body).toEqual({ message: "Estoque insuficiente. Disponível: 10" });
      });
    });

    describe("approval", () => {
      const PRODUCT = 1;

      beforeEach(() => adjustStock(PRODUCT, 10));

      const quoteWithPart = (quantity: number): number => {
        const { id } = createOrder();
        addItem(id, partItem(PRODUCT, quantity));
        addItem(id, SERVICE);
        return id;
      };

      it("opens the order, takes the stock and records who, when and the total", () => {
        const id = quoteWithPart(3);
        const total = getOrder(id).totalAmount;

        const res = approve(id);

        const order = res.body as Order;
        expect(res.status).toBe(200);
        expect(order.status).toBe("OPEN");
        expect(order.approvedByUserId).toBe(1);
        expect(order.approvedByUserName).toBe("Administrador Demo");
        expect(order.approvedTotal).toBe(total);
        expect(Date.parse(order.approvedAt as string)).not.toBeNaN();
        expect(stockOf(PRODUCT)).toBe(7);
        expect(lastMovement(PRODUCT)).toEqual(
          jasmine.objectContaining({
            type: "OUT",
            quantity: 3,
            previousQuantity: 10,
            newQuantity: 7,
            reason: `Saída automática - OS #${id} aprovada`,
            userName: "Administrador Demo",
          }),
        );
      });

      it("keeps the decision in the history with the total of the moment", () => {
        const id = quoteWithPart(1);
        const total = getOrder(id).totalAmount;

        approve(id);

        expect(decisions(id)).toEqual([
          jasmine.objectContaining({
            serviceOrderId: id,
            decision: "APPROVED",
            decidedByUserId: 1,
            decidedByUserName: "Administrador Demo",
            totalAmount: total,
            reason: null,
          }),
        ]);
      });

      it("refuses the whole approval when a part lacks stock and leaves everything as it was", () => {
        adjustStock(2, 1);
        const { id } = createOrder();
        addItem(id, partItem(PRODUCT, 2));
        addItem(id, partItem(2, 5));
        const movements = movementCount(PRODUCT);

        const res = approve(id);

        expect(res.status).toBe(400);
        expect(res.body).toEqual({ message: "Estoque insuficiente. Disponível: 1" });
        const order = getOrder(id);
        expect(order.status).toBe("QUOTE");
        expect(order.approvedAt).toBeNull();
        expect(stockOf(PRODUCT)).toBe(10);
        expect(stockOf(2)).toBe(1);
        expect(movementCount(PRODUCT)).toBe(movements);
        expect(decisions(id)).toEqual([]);
      });

      it("approves once the stock is replenished", () => {
        const id = quoteWithPart(11);
        expect(approve(id).status).toBe(400);

        adjustStock(PRODUCT, 11);

        expect(approve(id).status).toBe(200);
        expect(stockOf(PRODUCT)).toBe(0);
      });

      it("does not block the approval for an item whose product was deactivated", () => {
        const id = quoteWithPart(2);
        call("PATCH", `/products/${PRODUCT}/toggle-status`);

        expect(approve(id).status).toBe(200);
        expect(stockOf(PRODUCT)).toBe(8);
      });

      it("refuses to approve an order that is not a quote and takes the stock only once", () => {
        const id = quoteWithPart(3);
        approve(id);

        const again = approve(id);

        expect(again.status).toBe(400);
        expect(again.body).toEqual({ message: "Só pode ser aprovada uma OS com status ORÇAMENTO" });
        expect(stockOf(PRODUCT)).toBe(7);
        expect(decisions(id).length).toBe(1);
      });

      it("approves a quote with no items without moving any stock", () => {
        const { id } = createOrder();
        const movements = movementCount(PRODUCT);

        const res = approve(id);

        const order = res.body as Order;
        expect(res.status).toBe(200);
        expect(order.status).toBe("OPEN");
        expect(order.approvedTotal).toBe(0);
        expect(movementCount(PRODUCT)).toBe(movements);
        expect(decisions(id).map((d) => d.decision)).toEqual(["APPROVED"]);
      });

      it("answers 404 for an unknown order", () => {
        expect(approve(999999).status).toBe(404);
        expect(reject(999999).status).toBe(404);
        expect(call("GET", "/service-orders/999999/decisions").status).toBe(404);
      });

      it("requires authentication", () => {
        const { id } = createOrder();

        const res = call("POST", `/service-orders/${id}/approval`, { authorization: null });

        expect(res.status).toBe(401);
      });

      it("records the approver that is logged in", () => {
        const id = quoteWithService();

        const res = call("POST", `/service-orders/${id}/approval`, {
          authorization: "Bearer demo-token-2",
        });

        expect((res.body as Order).approvedByUserName).toBe("Operador Demo");
      });
    });

    describe("rejection", () => {
      const PRODUCT = 1;

      it("rejects the quote with a trimmed reason and keeps the stock", () => {
        adjustStock(PRODUCT, 10);
        const { id } = createOrder();
        addItem(id, partItem(PRODUCT, 3));
        const total = getOrder(id).totalAmount;

        const res = reject(id, { reason: "  Cliente achou caro  " });

        expect(res.status).toBe(200);
        expect((res.body as Order).status).toBe("REJECTED");
        expect(stockOf(PRODUCT)).toBe(10);
        expect(decisions(id)).toEqual([
          jasmine.objectContaining({
            decision: "REJECTED",
            decidedByUserName: "Administrador Demo",
            totalAmount: total,
            reason: "Cliente achou caro",
          }),
        ]);
      });

      it("rejects with no body or with a blank reason, keeping the reason empty", () => {
        const first = quoteWithService();
        const second = quoteWithService();

        reject(first);
        reject(second, { reason: "   " });

        expect(decisions(first)[0].reason).toBeNull();
        expect(decisions(second)[0].reason).toBeNull();
      });

      it("accepts a reason of 255 characters and refuses a longer one", () => {
        const accepted = quoteWithService();
        const refused = quoteWithService();

        expect(reject(accepted, { reason: "a".repeat(255) }).status).toBe(200);
        const res = reject(refused, { reason: "a".repeat(256) });

        expect(res.status).toBe(400);
        expect(res.body).toEqual({
          error: "Erro de validação",
          message: "Campos inválidos",
          errors: { reason: "Motivo da recusa deve ter no máximo 255 caracteres" },
        });
        expect(getOrder(refused).status).toBe("QUOTE");
        expect(decisions(refused)).toEqual([]);
      });

      it("refuses to reject an order that is not a quote", () => {
        const id = openOrder();

        const res = reject(id);

        expect(res.status).toBe(400);
        expect(res.body).toEqual({ message: "Só pode ser recusada uma OS com status ORÇAMENTO" });
        expect(getOrder(id).status).toBe("OPEN");
      });

      it("keeps the rejected order final and locked", () => {
        const id = quoteWithService();
        reject(id);
        const item = getOrder(id).items[0].id;

        const status = changeStatus(id, "CANCELLED");
        const update = call("PUT", `/service-orders/${id}`, { body: { notes: "x" } });
        const add = addItem(id, SERVICE);
        const remove = call("DELETE", `/service-orders/${id}/items/${item}`);
        const approval = approve(id);

        expect(status.body).toEqual({ message: "OS recusada não pode ter o status alterado" });
        expect(update.body).toEqual({ message: EDIT_MESSAGE });
        expect(add.body).toEqual({ message: EDIT_MESSAGE });
        expect(remove.body).toEqual({ message: EDIT_MESSAGE });
        expect(approval.body).toEqual({ message: "Só pode ser aprovada uma OS com status ORÇAMENTO" });
        expect(getOrder(id).status).toBe("REJECTED");
      });
    });

    describe("changes after approval", () => {
      const PRODUCT = 1;
      let id: number;
      let partItemId: number;

      const approvedOrder = (inProgress = false): void => {
        adjustStock(PRODUCT, 10);
        id = createOrder().id;
        addItem(id, partItem(PRODUCT, 3));
        addItem(id, SERVICE);
        approve(id);
        if (inProgress) changeStatus(id, "IN_PROGRESS");
        partItemId = getOrder(id).items[0].id;
      };

      beforeEach(() => approvedOrder());

      it("adds pending items without returning stock", () => {
        const res = addItem(id, partItem(PRODUCT, 2));
        expect(res.status).toBe(201);
        const order = res.body as Order;
        expect(order.status).toBe("OPEN");
        expect(order.hasPendingAddendum).toBeTrue();
        expect(order.pendingAddendumTotal).toBeGreaterThan(0);
        expect(order.items.slice(-1)[0].pendingApproval).toBeTrue();
        expect(stockOf(PRODUCT)).toBe(7);
      });

      it("restores only the removed approved part", () => {
        const pending = (addItem(id, partItem(PRODUCT, 2)).body as Order).items.slice(-1)[0];
        const before = movementCount(PRODUCT);
        call("DELETE", `/service-orders/${id}/items/${pending.id}`);
        expect(movementCount(PRODUCT)).toBe(before);
        const res = call("DELETE", `/service-orders/${id}/items/${partItemId}`);
        expect((res.body as Order).status).toBe("OPEN");
        expect(stockOf(PRODUCT)).toBe(10);
        expect(lastMovement(PRODUCT).reason).toBe(`Estorno - Item removido da OS #${id}`);
      });

      it("allows only increasing discounts and locks client and vehicle", () => {
        expect(call("PUT", `/service-orders/${id}`, { body: { discountAmount: 5 } }).status).toBe(200);
        expect(call("PUT", `/service-orders/${id}`, { body: { discountAmount: 0 } }).body).toEqual({
          message: "Não é possível reduzir o desconto de uma OS aprovada. Inclua um aditivo.",
        });
        expect(call("PUT", `/service-orders/${id}`, { body: { vehicleId: 2 } }).body).toEqual({
          message: "Não é possível trocar o cliente ou o veículo de uma OS aprovada. Cancele a OS e abra outra.",
        });
        expect(call("PUT", `/service-orders/${id}`, { body: { clientId: 2, vehicleId: 3 } }).status).toBe(400);
        expect(stockOf(PRODUCT)).toBe(7);
      });

      it("stays approved when only the notes or the mileage change", () => {
        const res = call("PUT", `/service-orders/${id}`, {
          body: { notes: "Troca feita", entryMileage: 12345, discountAmount: 0 },
        });

        const order = res.body as Order;
        expect(order.status).toBe("OPEN");
        expect(order.approvedAt).not.toBeNull();
        expect(stockOf(PRODUCT)).toBe(7);
      });

      it("blocks completion until the addendum is approved and preserves original approval", () => {
        changeStatus(id, "IN_PROGRESS");
        const original = getOrder(id);
        addItem(id, partItem(PRODUCT, 2));
        expect(changeStatus(id, "COMPLETED").body).toEqual({
          message: "Há itens aguardando aprovação do cliente. Aprove ou recuse o aditivo antes de concluir.",
        });
        const order = approve(id).body as Order;
        expect(order.status).toBe("IN_PROGRESS");
        expect(order.approvedAt).toBe(original.approvedAt);
        expect(order.hasPendingAddendum).toBeFalse();
        expect(order.pendingAddendumTotal).toBe(0);
        expect(stockOf(PRODUCT)).toBe(5);
      });

      it("rolls back an addendum approval if stock is insufficient", () => {
        addItem(id, partItem(PRODUCT, 2));
        addItem(id, partItem(PRODUCT, 6));
        expect(approve(id).status).toBe(400);
        expect(stockOf(PRODUCT)).toBe(7);
        expect(getOrder(id).hasPendingAddendum).toBeTrue();
        expect(decisions(id).length).toBe(1);
      });

      it("rolls back rejection when the remaining subtotal would be below the discount", () => {
        addItem(id, { type: "SERVICE", description: "Extra", quantity: 1, unitPrice: 100 });
        const subtotal = getOrder(id).totalAmount;
        expect(call("PUT", `/service-orders/${id}`, { body: { discountAmount: subtotal } }).status).toBe(200);
        expect(reject(id).status).toBe(400);
        expect(getOrder(id).hasPendingAddendum).toBeTrue();
        expect(decisions(id).length).toBe(1);
      });

      it("decides an addendum while waiting for parts", () => {
        changeStatus(id, "IN_PROGRESS");
        addItem(id, SERVICE);
        changeStatus(id, "WAITING_PARTS");
        expect(approve(id).body).toEqual(jasmine.objectContaining({ status: "WAITING_PARTS", hasPendingAddendum: false }));
      });

      it("keeps every decision and records the new total on the second approval", () => {
        const first = getOrder(id).approvedTotal as number;
        addItem(id, { type: "SERVICE", description: "Extra", quantity: 1, unitPrice: 50 });

        const res = approve(id);

        expect((res.body as Order).approvedTotal).toBe(first + 50);
        expect(decisions(id).map((d) => [d.decision, d.totalAmount, d.scope])).toEqual([
          ["APPROVED", first, "ORDER"],
          ["APPROVED", first + 50, "ADDENDUM"],
        ]);
      });

      it("keeps the earlier approval in the history when the addendum is rejected", () => {
        addItem(id, SERVICE);

        reject(id, { reason: "Mudou de ideia" });

        expect(decisions(id).map((d) => [d.decision, d.scope])).toEqual([["APPROVED", "ORDER"], ["REJECTED", "ADDENDUM"]]);
        expect(getOrder(id).status).toBe("OPEN");
        expect(getOrder(id).items.length).toBe(2);
        expect(stockOf(PRODUCT)).toBe(7);
      });

      it("does not return to quote when the change fails", () => {
        const discount = call("PUT", `/service-orders/${id}`, { body: { discountAmount: 9999 } });
        call("PATCH", `/products/${PRODUCT}/toggle-status`);
        const inactive = addItem(id, partItem(PRODUCT, 1));

        expect(discount.status).toBe(400);
        expect(inactive.body).toEqual({ message: "Produto inativo" });
        const order = getOrder(id);
        expect(order.status).toBe("OPEN");
        expect(order.approvedAt).not.toBeNull();
        expect(order.items.length).toBe(2);
        expect(stockOf(PRODUCT)).toBe(7);
      });

      it("cancels an approved order putting the stock back", () => {
        changeStatus(id, "CANCELLED");

        expect(stockOf(PRODUCT)).toBe(10);
        expect(lastMovement(PRODUCT).reason).toBe(`Estorno - OS #${id} cancelada`);
      });

      it("cancels an order with pending parts and restores only approved stock", () => {
        addItem(id, partItem(PRODUCT, 2));
        const before = movementCount(PRODUCT);

        changeStatus(id, "CANCELLED");

        expect(stockOf(PRODUCT)).toBe(10);
        expect(movementCount(PRODUCT)).toBe(before + 1);
      });

      it("keeps an order waiting for parts locked", () => {
        approvedOrder(true);
        changeStatus(id, "WAITING_PARTS");

        const res = addItem(id, SERVICE);

        expect(res.body).toEqual({ message: EDIT_MESSAGE });
        expect(getOrder(id).approvedAt).not.toBeNull();
      });
    });

    describe("orders from before quotes", () => {
      const PRODUCT = 1;

      beforeEach(() => adjustStock(PRODUCT, 10));

      it("has no approval data and no decisions", () => {
        const order = legacyOrder();

        expect(order.approvedAt ?? null).toBeNull();
        expect(order.approvedTotal ?? null).toBeNull();
        expect(decisions(order.id)).toEqual([]);
      });

      it("takes the stock of a part when it is added", () => {
        const { id } = legacyOrder();

        const res = addItem(id, partItem(PRODUCT, 3));

        expect(res.status).toBe(201);
        expect((res.body as Order).status).toBe("OPEN");
        expect(stockOf(PRODUCT)).toBe(7);
        expect(lastMovement(PRODUCT)).toEqual(
          jasmine.objectContaining({
            type: "OUT",
            quantity: 3,
            previousQuantity: 10,
            newQuantity: 7,
            reason: `Saída automática - OS #${id}`,
            userName: "Administrador Demo",
          }),
        );
      });

      it("rejects a part larger than the stock and leaves everything untouched", () => {
        const order = legacyOrder();
        const before = movementCount(PRODUCT);

        const res = addItem(order.id, partItem(PRODUCT, 11));

        expect(res.status).toBe(400);
        expect(res.body).toEqual({ message: "Estoque insuficiente. Disponível: 10" });
        expect(stockOf(PRODUCT)).toBe(10);
        expect(movementCount(PRODUCT)).toBe(before);
        expect(getOrder(order.id).items.length).toBe(order.items.length);
      });

      it("puts only the removed part back, without returning to quote", () => {
        const { id } = legacyOrder();
        const item = (addItem(id, partItem(PRODUCT, 3)).body as Order).items.slice(-1)[0];

        const res = call("DELETE", `/service-orders/${id}/items/${item.id}`);

        expect((res.body as Order).status).toBe("OPEN");
        expect(stockOf(PRODUCT)).toBe(10);
        expect(lastMovement(PRODUCT)).toEqual(
          jasmine.objectContaining({
            type: "IN",
            quantity: 3,
            reason: `Estorno - Item removido da OS #${id}`,
          }),
        );
      });

      it("keeps its status when the discount changes", () => {
        const { id } = legacyOrder();

        const res = call("PUT", `/service-orders/${id}`, { body: { discountAmount: 1 } });

        expect((res.body as Order).status).toBe("OPEN");
      });

      it("cannot be approved and goes on to in progress and cancellation", () => {
        const { id } = legacyOrder();

        expect(approve(id).body).toEqual({
          message: "Só pode ser aprovada uma OS com status ORÇAMENTO",
        });
        expect(changeStatus(id, "IN_PROGRESS").status).toBe(200);
        expect(changeStatus(id, "CANCELLED").status).toBe(200);
      });
    });

    describe("decisions", () => {
      it("does not mix the decisions of different orders", () => {
        const first = quoteWithService();
        const second = quoteWithService();
        approve(first);
        reject(second);

        expect(decisions(first).map((d) => d.decision)).toEqual(["APPROVED"]);
        expect(decisions(second).map((d) => d.decision)).toEqual(["REJECTED"]);
      });

      it("is empty for an order with no decision", () => {
        expect(decisions(quoteWithService())).toEqual([]);
      });
    });

    describe("status transitions", () => {
      const STATUSES = [
        "QUOTE",
        "OPEN",
        "IN_PROGRESS",
        "WAITING_PARTS",
        "COMPLETED",
        "CANCELLED",
        "REJECTED",
      ];
      const PATH_TO: Record<string, string[]> = {
        QUOTE: [],
        OPEN: ["APPROVE"],
        IN_PROGRESS: ["APPROVE", "IN_PROGRESS"],
        WAITING_PARTS: ["APPROVE", "IN_PROGRESS", "WAITING_PARTS"],
        COMPLETED: ["APPROVE", "IN_PROGRESS", "COMPLETED"],
        CANCELLED: ["CANCELLED"],
        REJECTED: ["REJECT"],
      };
      const ALLOWED: Record<string, string[]> = {
        QUOTE: ["CANCELLED"],
        OPEN: ["IN_PROGRESS", "CANCELLED"],
        IN_PROGRESS: ["WAITING_PARTS", "COMPLETED", "CANCELLED"],
        WAITING_PARTS: ["IN_PROGRESS", "CANCELLED"],
        COMPLETED: [],
        CANCELLED: [],
        REJECTED: [],
      };

      const orderIn = (status: string): number => {
        const id = quoteWithService();
        PATH_TO[status].forEach((step) => {
          if (step === "APPROVE") approve(id);
          else if (step === "REJECT") reject(id);
          else changeStatus(id, step);
        });
        return id;
      };

      it("accepts exactly the transitions of the API table", () => {
        for (const current of STATUSES) {
          for (const target of STATUSES) {
            const res = changeStatus(orderIn(current), target);

            expect(res.status)
              .withContext(`${current} -> ${target}`)
              .toBe(ALLOWED[current].includes(target) ? 200 : 400);
          }
        }
      });

      it("reports an invalid transition", () => {
        const res = changeStatus(orderIn("OPEN"), "COMPLETED");

        expect(res.body).toEqual({ message: "Transição inválida: OPEN → COMPLETED" });
      });

      it("does not send an order back to quote through the status", () => {
        const res = changeStatus(orderIn("OPEN"), "QUOTE");

        expect(res.body).toEqual({ message: "Transição inválida: OPEN → QUOTE" });
      });

      it("points to the dedicated actions when a quote is approved or rejected by status", () => {
        const message = "Para aprovar ou recusar o orçamento, use as ações de aprovação e recusa";
        const id = orderIn("QUOTE");

        expect(changeStatus(id, "OPEN").body).toEqual({ message });
        expect(changeStatus(id, "REJECTED").body).toEqual({ message });
        expect(changeStatus(id, "IN_PROGRESS").body).toEqual({
          message: "Transição inválida: QUOTE → IN_PROGRESS",
        });
        expect(getOrder(id).status).toBe("QUOTE");
      });

      it("keeps the status final once completed", () => {
        const res = changeStatus(orderIn("COMPLETED"), "IN_PROGRESS");

        expect(res.body).toEqual({ message: "OS já concluída não pode ter o status alterado" });
      });

      it("keeps the status final once cancelled", () => {
        const res = changeStatus(orderIn("CANCELLED"), "OPEN");

        expect(res.body).toEqual({ message: "OS cancelada não pode ter o status alterado" });
      });

      it("keeps the status final once rejected", () => {
        const res = changeStatus(orderIn("REJECTED"), "QUOTE");

        expect(res.body).toEqual({ message: "OS recusada não pode ter o status alterado" });
      });

      it("keeps the order unchanged when the transition is refused", () => {
        const id = orderIn("OPEN");

        changeStatus(id, "COMPLETED");

        expect(getOrder(id).status).toBe("OPEN");
        expect(getOrder(id).completedAt).toBeUndefined();
      });

      it("accepts the status in lower case", () => {
        expect(changeStatus(orderIn("OPEN"), "in_progress").status).toBe(200);
      });

      it("rejects a missing or unknown status", () => {
        const id = orderIn("OPEN");

        expect(call("PATCH", `/service-orders/${id}/status`, { body: {} }).body).toEqual({
          message: "Campo 'status' é obrigatório",
        });
        const unknown = changeStatus(id, "DONE");
        expect(unknown.status).toBe(400);
        expect(unknown.body).toEqual({
          message:
            "Status inválido: 'DONE'. Valores aceitos: [QUOTE, OPEN, IN_PROGRESS, WAITING_PARTS, COMPLETED, CANCELLED, REJECTED]",
        });
      });

      it("raises the vehicle mileage when the entry mileage is higher", () => {
        const id = openOrder({ entryMileage: 99999 });
        changeStatus(id, "IN_PROGRESS");

        changeStatus(id, "COMPLETED");

        const vehicle = call("GET", "/vehicles/1").body as { currentMileage: number };
        expect(vehicle.currentMileage).toBe(99999);
      });

      it("keeps the vehicle mileage when the entry mileage is lower", () => {
        const mileage = (call("GET", "/vehicles/1").body as { currentMileage: number }).currentMileage;
        const id = openOrder({ entryMileage: mileage - 1 });
        changeStatus(id, "IN_PROGRESS");

        changeStatus(id, "COMPLETED");

        const vehicle = call("GET", "/vehicles/1").body as { currentMileage: number };
        expect(vehicle.currentMileage).toBe(mileage);
      });
    });

    describe("editing", () => {
      const NOT_EDITABLE = ["WAITING_PARTS", "COMPLETED", "CANCELLED", "REJECTED"];
      const PATH_TO: Record<string, string[]> = {
        WAITING_PARTS: ["APPROVE", "IN_PROGRESS", "WAITING_PARTS"],
        COMPLETED: ["APPROVE", "IN_PROGRESS", "COMPLETED"],
        CANCELLED: ["CANCELLED"],
        REJECTED: ["REJECT"],
      };

      const lockedOrder = (status: string): Order => {
        adjustStock(1, 10);
        const { id } = createOrder();
        addItem(id, partItem(1, 1));
        PATH_TO[status].forEach((step) => {
          if (step === "APPROVE") approve(id);
          else if (step === "REJECT") reject(id);
          else changeStatus(id, step);
        });
        return getOrder(id);
      };

      it("allows editing while the order is a quote, open or in progress", () => {
        const quote = createOrder().id;
        const open = openOrder();
        const inProgress = openOrder();
        changeStatus(inProgress, "IN_PROGRESS");

        for (const id of [quote, open, inProgress]) {
          const edit = [
            call("PUT", `/service-orders/${id}`, { body: { notes: "ok" } }).status,
            addItem(id, { type: "SERVICE", description: "Item", quantity: 1, unitPrice: 10 }).status,
          ];

          expect(edit).toEqual([200, 201]);
        }
      });

      it("refuses to update an order that is not editable", () => {
        for (const status of NOT_EDITABLE) {
          const order = lockedOrder(status);

          const res = call("PUT", `/service-orders/${order.id}`, { body: { notes: "novo" } });

          expect(res.status).withContext(status).toBe(400);
          expect(res.body).toEqual({ message: EDIT_MESSAGE });
          expect(getOrder(order.id).notes).toBe(order.notes);
        }
      });

      it("refuses to add items to an order that is not editable", () => {
        for (const status of NOT_EDITABLE) {
          const order = lockedOrder(status);
          const stock = stockOf(1);

          const res = addItem(order.id, partItem(1, 1));

          expect(res.status).withContext(status).toBe(400);
          expect(res.body).toEqual({ message: EDIT_MESSAGE });
          expect(getOrder(order.id).items.length).toBe(order.items.length);
          expect(stockOf(1)).toBe(stock);
        }
      });

      it("refuses to remove items from an order that is not editable", () => {
        for (const status of NOT_EDITABLE) {
          const order = lockedOrder(status);
          const stock = stockOf(1);

          const res = call("DELETE", `/service-orders/${order.id}/items/${order.items[0].id}`);

          expect(res.status).withContext(status).toBe(400);
          expect(res.body).toEqual({ message: EDIT_MESSAGE });
          expect(getOrder(order.id).items.length).toBe(order.items.length);
          expect(stockOf(1)).toBe(stock);
        }
      });
    });
  });

  describe("simulated history", () => {
    const all = <T>(path: string) =>
      (call("GET", path, { params: { size: "100000" } }).body as { content: T[] }).content;

    it("spans two years of orders", () => {
      const orders = all<{ createdAt: string }>("/service-orders");
      const ageInDays = (iso: string) => (Date.now() - Date.parse(iso)) / 86_400_000;

      expect(orders.length).toBeGreaterThan(1000);
      expect(ageInDays(orders[orders.length - 1].createdAt)).toBeGreaterThan(720);
      expect(ageInDays(orders[0].createdAt)).toBeLessThan(2);
    });

    it("keeps every stock history consistent with the current stock", () => {
      const products = all<{ id: number; stockQuantity: number }>("/products");

      for (const product of products) {
        const history = all<{ previousQuantity: number; newQuantity: number }>(
          `/products/${product.id}/stock/history`,
        );
        expect(history.every((m) => m.newQuantity >= 0)).toBeTrue();
        const net = history.reduce((s, m) => s + m.newQuantity - m.previousQuantity, 0);
        expect(net).toBe(product.stockQuantity);
      }
    });

    it("does not reuse simulated ids", () => {
      const highest = Math.max(...all<{ id: number }>("/service-orders").map((o) => o.id));
      const created = call("POST", "/service-orders", {
        body: { clientId: 1, vehicleId: 1 },
      });

      expect((created.body as { id: number }).id).toBe(highest + 1);
    });
  });

  it("restores the seed data on reset", () => {
    call("PATCH", "/clients/1/toggle-status");
    backend.reset();

    expect((call("GET", "/clients/1").body as { active: boolean }).active).toBeTrue();
  });
  describe("vehicles due for revision", () => {
    interface Revision {
      clientId: number;
      clientName: string;
      clientPhone: string | null;
      vehicleId: number;
      licensePlate: string;
      brand: string;
      model: string;
      lastServiceOrderId: number;
      lastServiceDate: string;
      lastServiceMileage: number | null;
      currentMileage: number | null;
      revisionIntervalMonths: number | null;
      revisionIntervalKm: number | null;
      monthsSinceLastService: number;
      kmSinceLastService: number | null;
      triggeredBy: string[];
    }

    interface RevisionPage {
      content: Revision[];
      totalElements: number;
      totalPages: number;
      size: number;
      number: number;
    }

    const FIRST_SERVICE = new Date(2026, 0, 15, 12);

    const revisionPage = (params: Record<string, string> = {}): RevisionPage =>
      call("GET", "/vehicles/revision-due", { params }).body as RevisionPage;

    const allRevisions = (): Revision[] =>
      revisionPage({ size: "100000" }).content;

    const revisionOf = (vehicleId: number): Revision | undefined =>
      allRevisions().find((revision) => revision.vehicleId === vehicleId);

    const createVehicle = (body: Record<string, unknown> = {}): number =>
      (
        call("POST", "/vehicles", {
          body: {
            clientId: 1,
            licensePlate: `TST${Math.floor(1000 + Math.random() * 8999)}`,
            brand: "Honda",
            model: "CG 160",
            ...body,
          },
        }).body as { id: number }
      ).id;

    const completeOrder = (
      vehicleId: number,
      entryMileage: number | null = 1000,
    ): number => {
      const id = createOrder({ vehicleId, entryMileage, items: [{ type: "SERVICE", description: "Revisão", quantity: 1, unitPrice: 100 }] }).id;
      approve(id);
      changeStatus(id, "IN_PROGRESS");
      changeStatus(id, "COMPLETED");
      return id;
    };

    const setMileage = (vehicleId: number, currentMileage: number): void => {
      const vehicle = call("GET", `/vehicles/${vehicleId}`).body as Record<string, unknown>;
      call("PUT", `/vehicles/${vehicleId}`, { body: { ...vehicle, currentMileage } });
    };

    const on = (date: Date): void => {
      jasmine.clock().mockDate(date);
    };

    beforeEach(() => {
      jasmine.clock().install();
      on(FIRST_SERVICE);
      backend = new DemoBackend();
    });

    afterEach(() => jasmine.clock().uninstall());

    it("requires authentication", () => {
      const res = call("GET", "/vehicles/revision-due", { authorization: null });

      expect(res.status).toBe(401);
    });

    it("lists a vehicle on the day its month interval is reached, not before", () => {
      const vehicleId = createVehicle({ revisionIntervalMonths: 6 });
      completeOrder(vehicleId);

      on(new Date(2026, 6, 14, 9));
      expect(revisionOf(vehicleId)).toBeUndefined();

      on(new Date(2026, 6, 15, 9));
      const revision = revisionOf(vehicleId);
      expect(revision?.triggeredBy).toEqual(["MONTHS"]);
      expect(revision?.monthsSinceLastService).toBe(6);
    });

    it("counts only complete calendar months like the API", () => {
      on(new Date(2026, 0, 31, 12));
      const vehicleId = createVehicle({ revisionIntervalMonths: 1 });
      completeOrder(vehicleId);

      on(new Date(2026, 1, 28, 12));
      expect(revisionOf(vehicleId)).toBeUndefined();

      on(new Date(2026, 2, 31, 12));
      expect(revisionOf(vehicleId)?.monthsSinceLastService).toBe(2);
    });

    it("returns the whole contract of a row", () => {
      const vehicleId = createVehicle({
        revisionIntervalMonths: 6,
        revisionIntervalKm: 3000,
        currentMileage: 1000,
      });
      const orderId = completeOrder(vehicleId, 1000);
      setMileage(vehicleId, 4500);
      on(new Date(2026, 7, 20, 9));

      const revision = revisionOf(vehicleId);

      expect(revision).toEqual({
        clientId: 1,
        clientName: "Carlos Almeida",
        clientPhone: "(11) 98888-1001",
        vehicleId,
        licensePlate: jasmine.any(String) as unknown as string,
        brand: "Honda",
        model: "CG 160",
        lastServiceOrderId: orderId,
        lastServiceDate: "2026-01-15",
        lastServiceMileage: 1000,
        currentMileage: 4500,
        revisionIntervalMonths: 6,
        revisionIntervalKm: 3000,
        monthsSinceLastService: 7,
        kmSinceLastService: 3500,
        triggeredBy: ["MONTHS", "KM"],
      });
    });

    it("lists by mileage only, at exactly the interval and not one km before", () => {
      const vehicleId = createVehicle({ revisionIntervalKm: 500 });
      completeOrder(vehicleId, 1000);

      setMileage(vehicleId, 1499);
      expect(revisionOf(vehicleId)).toBeUndefined();

      setMileage(vehicleId, 1500);
      expect(revisionOf(vehicleId)?.triggeredBy).toEqual(["KM"]);
    });

    it("lists when either criterion is reached", () => {
      const vehicleId = createVehicle({ revisionIntervalMonths: 6, revisionIntervalKm: 500 });
      completeOrder(vehicleId, 1000);

      setMileage(vehicleId, 1600);

      expect(revisionOf(vehicleId)?.triggeredBy).toEqual(["KM"]);
    });

    it("switches off the criterion whose interval is missing", () => {
      const vehicleId = createVehicle({ revisionIntervalKm: 500 });
      completeOrder(vehicleId, 1000);
      on(new Date(2030, 0, 15));

      expect(revisionOf(vehicleId)).toBeUndefined();
    });

    it("does not list a vehicle without any interval", () => {
      const vehicleId = createVehicle();
      completeOrder(vehicleId, 1000);
      setMileage(vehicleId, 900000);
      on(new Date(2030, 0, 15));

      expect(revisionOf(vehicleId)).toBeUndefined();
    });

    it("does not use the mileage criterion without entry mileage, but lists by months", () => {
      const vehicleId = createVehicle({ revisionIntervalMonths: 6, revisionIntervalKm: 100, currentMileage: 5000 });
      completeOrder(vehicleId, null);

      expect(revisionOf(vehicleId)).toBeUndefined();

      on(new Date(2026, 6, 15, 9));
      const revision = revisionOf(vehicleId);
      expect(revision?.triggeredBy).toEqual(["MONTHS"]);
      expect(revision?.kmSinceLastService).toBeNull();
      expect(revision?.lastServiceMileage).toBeNull();
    });

    it("does not use the mileage criterion when the vehicle has no current mileage", () => {
      const vehicleId = createVehicle({ revisionIntervalKm: 100 });
      completeOrder(vehicleId, 1000);
      call("PUT", `/vehicles/${vehicleId}`, {
        body: { ...(call("GET", `/vehicles/${vehicleId}`).body as object), currentMileage: null },
      });

      expect(revisionOf(vehicleId)).toBeUndefined();
    });

    it("does not list a vehicle without a completed order", () => {
      const vehicleId = createVehicle({ revisionIntervalMonths: 1 });
      const open = createOrder({ vehicleId, entryMileage: 1000 }).id;
      approve(open);
      const cancelled = createOrder({ vehicleId, entryMileage: 1000 }).id;
      changeStatus(cancelled, "CANCELLED");
      on(new Date(2030, 0, 15));

      expect(getOrder(open).status).toBe("OPEN");
      expect(revisionOf(vehicleId)).toBeUndefined();
    });

    it("uses only the latest completed order", () => {
      const vehicleId = createVehicle({ revisionIntervalMonths: 6 });
      completeOrder(vehicleId, 1000);
      on(new Date(2026, 4, 10, 12));
      const latest = completeOrder(vehicleId, 2000);

      on(new Date(2026, 6, 20, 12));
      expect(revisionOf(vehicleId)).toBeUndefined();

      on(new Date(2026, 10, 10, 12));
      const revision = revisionOf(vehicleId);
      expect(revision?.lastServiceOrderId).toBe(latest);
      expect(revision?.lastServiceMileage).toBe(2000);
      expect(revision?.lastServiceDate).toBe("2026-05-10");
    });

    it("ignores a cancelled order newer than the completed one", () => {
      const vehicleId = createVehicle({ revisionIntervalMonths: 6 });
      const completed = completeOrder(vehicleId, 1000);
      on(new Date(2026, 5, 1, 12));
      changeStatus(createOrder({ vehicleId }).id, "CANCELLED");

      on(new Date(2026, 6, 15, 12));

      expect(revisionOf(vehicleId)?.lastServiceOrderId).toBe(completed);
    });

    it("hides inactive vehicles and vehicles of inactive clients", () => {
      const inactiveVehicle = createVehicle({ revisionIntervalMonths: 1 });
      const inactiveOwner = createVehicle({ clientId: 2, revisionIntervalMonths: 1 });
      completeOrder(inactiveVehicle);
      const ownerOrder = createOrder({ clientId: 2, vehicleId: inactiveOwner, entryMileage: 1000, items: [{ type: "SERVICE", description: "Revisão", quantity: 1, unitPrice: 100 }] }).id;
      approve(ownerOrder);
      changeStatus(ownerOrder, "IN_PROGRESS");
      changeStatus(ownerOrder, "COMPLETED");
      on(new Date(2026, 3, 15));
      expect(revisionOf(inactiveVehicle)).toBeDefined();
      expect(revisionOf(inactiveOwner)).toBeDefined();

      call("PATCH", `/vehicles/${inactiveVehicle}/toggle-status`);
      call("PATCH", "/clients/2/toggle-status");

      expect(revisionOf(inactiveVehicle)).toBeUndefined();
      expect(revisionOf(inactiveOwner)).toBeUndefined();
    });

    it("orders by the oldest last service and paginates on the server", () => {
      const rows = allRevisions();
      const dates = rows.map((row) => row.lastServiceDate);

      expect(rows.length).toBeGreaterThan(5);
      expect(dates).toEqual([...dates].sort());

      const first = revisionPage({ page: "0", size: "3" });
      const second = revisionPage({ page: "1", size: "3" });
      expect(first.content.map((r) => r.vehicleId)).toEqual(rows.slice(0, 3).map((r) => r.vehicleId));
      expect(second.content.map((r) => r.vehicleId)).toEqual(rows.slice(3, 6).map((r) => r.vehicleId));
      expect(first.totalElements).toBe(rows.length);
      expect(first.totalPages).toBe(Math.ceil(rows.length / 3));
      expect(first.size).toBe(3);
      expect(second.number).toBe(1);
    });

    it("breaks ties of the last service date by vehicle id", () => {
      const first = createVehicle({ revisionIntervalMonths: 1 });
      const second = createVehicle({ revisionIntervalMonths: 1 });
      completeOrder(second);
      completeOrder(first);
      on(new Date(2026, 3, 15));

      const ids = allRevisions()
        .filter((row) => row.lastServiceDate === "2026-01-15")
        .map((row) => row.vehicleId);

      expect(ids.indexOf(first)).toBeLessThan(ids.indexOf(second));
    });

    it("ignores the sort parameter", () => {
      const plain = allRevisions().map((row) => row.vehicleId);
      const sorted = revisionPage({ size: "100000", sort: "licensePlate,desc" }).content.map(
        (row) => row.vehicleId,
      );

      expect(sorted).toEqual(plain);
    });

    it("seeds revision intervals in some demo vehicles", () => {
      const vehicles = (
        call("GET", "/vehicles", { params: { size: "100000" } }).body as {
          content: { revisionIntervalMonths?: number | null; revisionIntervalKm?: number | null }[];
        }
      ).content;

      expect(vehicles.some((v) => v.revisionIntervalMonths != null)).toBeTrue();
      expect(vehicles.some((v) => v.revisionIntervalKm != null)).toBeTrue();
      expect(vehicles.some((v) => v.revisionIntervalMonths == null && v.revisionIntervalKm == null)).toBeTrue();
    });

    it("rejects non-positive intervals with the API messages", () => {
      const res = call("POST", "/vehicles", {
        body: {
          clientId: 1,
          licensePlate: "QWE1R23",
          brand: "X",
          model: "Y",
          revisionIntervalMonths: 0,
          revisionIntervalKm: -1,
        },
      });

      expect(res.status).toBe(400);
      expect((res.body as { errors: Record<string, string> }).errors).toEqual({
        revisionIntervalMonths: "O intervalo de revisão em meses deve ser maior que zero",
        revisionIntervalKm: "O intervalo de revisão em quilômetros deve ser maior que zero",
      });
    });

    it("clears an interval when the update sends null", () => {
      const vehicleId = createVehicle({ revisionIntervalMonths: 6 });
      call("PUT", `/vehicles/${vehicleId}`, {
        body: {
          ...(call("GET", `/vehicles/${vehicleId}`).body as object),
          revisionIntervalMonths: null,
        },
      });

      expect((call("GET", `/vehicles/${vehicleId}`).body as { revisionIntervalMonths: number | null }).revisionIntervalMonths).toBeNull();
    });

    describe("on any date", () => {
      const dueCountOn = (date: Date): number => {
        on(date);
        backend = new DemoBackend();
        return revisionPage().totalElements;
      };

      const datesFrom = (start: Date, days: number, step = 1): Date[] =>
        Array.from(
          { length: Math.ceil(days / step) },
          (_, index) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + index * step, 12),
        );

      it("has at least one row on every day of a month", () => {
        for (const date of datesFrom(new Date(2026, 11, 1), 31)) {
          expect(dueCountOn(date)).withContext(date.toDateString()).toBeGreaterThan(0);
        }
      });

      it("has at least one row on a weekly sweep over two years", () => {
        for (const date of datesFrom(new Date(2025, 0, 1), 731, 7)) {
          expect(dueCountOn(date)).withContext(date.toDateString()).toBeGreaterThan(0);
        }
      });

      it("has at least one row at the turn of every month of a leap year", () => {
        for (let month = 0; month < 12; month++) {
          for (const day of [1, 28, 29, 30, 31]) {
            const date = new Date(2028, month, day, 12);
            if (date.getMonth() !== month) continue;
            expect(dueCountOn(date)).withContext(date.toDateString()).toBeGreaterThan(0);
          }
        }
      });
    });
  });

  describe("protected deletion", () => {
    const targetId = 99999;
    const userMessage = "Não é possível excluir o usuário: ele possui histórico no sistema. Desative-o em vez de excluir.";
    const productMessage = "Não é possível excluir o produto: ele possui uso em ordens de serviço ou movimentações de estoque. Desative-o em vez de excluir.";
    const deleteTarget = (resource: string, authorization = "Bearer demo-token-1") =>
      call("DELETE", `/${resource}/${targetId}`, { authorization });

    beforeEach(() => {
      const db = backend["db"];
      db.users.push({ id: targetId, name: "Novo", email: "novo@demo.com", password: "demo123", role: "OPERADOR", canReversePayments: false, active: true });
      db.categories.push({ id: targetId, name: "Nova", active: false });
      db.vehicles.push({ id: targetId, clientId: 1, licensePlate: "XYZ1A23", brand: "Honda", model: "CG" });
      db.products.push({ id: targetId, name: "Novo", salePrice: 10, stockQuantity: 0 });
    });

    for (const resource of ["vehicles", "products", "categories", "users"]) {
      it(`deletes an unused ${resource} and returns 404 afterwards`, () => {
        expect(deleteTarget(resource)).toEqual({ status: 204, body: null });
        expect(call("GET", `/${resource}/${targetId}`).status).toBe(404);
        expect(deleteTarget(resource).status).toBe(404);
      });

      it(`denies mechanic deletion of ${resource}`, () => {
        expect(deleteTarget(resource, "Bearer demo-token-3").status).toBe(403);
      });

      it(`checks operator permission on ${resource}`, () => {
        expect(deleteTarget(resource, "Bearer demo-token-2").status).toBe(resource === "users" ? 403 : 204);
      });
    }

    it("blocks vehicles with service orders", () => {
      backend["db"].orders.push({ clientId: 1, vehicleId: targetId });
      expect(deleteTarget("vehicles")).toEqual({
        status: 409,
        body: { message: "Não é possível excluir o veículo: ele possui ordens de serviço ou histórico vinculado. Desative-o em vez de excluir." },
      });
    });

    it("blocks products used in service orders", () => {
      backend["db"].orders.push({ clientId: 1, vehicleId: 1, items: [{ type: "PART", productId: targetId, description: "Peça", quantity: 1, unitPrice: 10 }] });
      expect(deleteTarget("products")).toEqual({ status: 409, body: { message: productMessage } });
    });

    it("blocks products with stock movements", () => {
      backend["db"].movements.push({ productId: targetId, type: "IN", quantity: 1 });
      expect(deleteTarget("products")).toEqual({ status: 409, body: { message: productMessage } });
    });

    for (const active of [true, false]) {
      it(`blocks categories with linked products (active=${active})`, () => {
        const product = backend["db"].products.find((item) => item.id === targetId)!;
        Object.assign(product, { active, categoryId: targetId });
        expect(deleteTarget("categories")).toEqual({
          status: 409,
          body: { message: "Não é possível excluir a categoria: ela possui produtos vinculados. Desative-a em vez de excluir." },
        });
      });
    }

    it("blocks deletion of the signed-in user", () => {
      expect(call("DELETE", "/users/1")).toEqual({
        status: 400, body: { message: "Você não pode excluir o próprio usuário." },
      });
    });

    it("blocks deletion of the last active administrator", () => {
      const db = backend["db"];
      const requester = db.users.find((user) => user.id === targetId)!;
      requester.role = "ADMIN";
      requester.active = undefined;
      expect(call("DELETE", "/users/1", { authorization: `Bearer demo-token-${targetId}` })).toEqual({
        status: 409, body: { message: "Não é possível excluir o último administrador ativo." },
      });
    });

    for (const field of ["userId", "responsibleId", "approvedByUserId"] as const) {
      it(`blocks users referenced by orders through ${field}`, () => {
        backend["db"].orders.push({ clientId: 1, vehicleId: 1, [field]: targetId });
        expect(deleteTarget("users")).toEqual({ status: 409, body: { message: userMessage } });
      });
    }

    for (const field of ["userId", "reversedByUserId"] as const) {
      it(`blocks users referenced by payments through ${field}`, () => {
        backend["db"].payments[0][field] = targetId;
        expect(deleteTarget("users")).toEqual({ status: 409, body: { message: userMessage } });
      });
    }

    it("blocks users with stock movements even after a name change", () => {
      backend["db"].movements.push({ type: "IN", quantity: 1, userId: targetId, userName: "Nome anterior" });
      expect(deleteTarget("users")).toEqual({ status: 409, body: { message: userMessage } });
    });

    for (const field of ["requestedByUserId", "decidedByUserId"] as const) {
      it(`blocks users referenced by cancellation requests through ${field}`, () => {
        backend["db"].cancellationRequests[0][field] = targetId;
        expect(deleteTarget("users")).toEqual({ status: 409, body: { message: userMessage } });
      });
    }

    it("blocks users referenced by order decisions", () => {
      backend["db"].decisions.push({
        id: targetId, serviceOrderId: 1, decision: "APPROVED", decidedAt: "2026-12-01",
        decidedByUserId: targetId, decidedByUserName: "Novo", totalAmount: 10, reason: null,
      });
      expect(deleteTarget("users")).toEqual({ status: 409, body: { message: userMessage } });
    });
  });

});
