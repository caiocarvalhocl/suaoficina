import { DemoBackend } from "./demo-backend";
import { ServiceOrder, QuoteLink } from "../services/service-order.service";
import { PublicQuote } from "../services/public-quote.service";

describe("Demo quote links", () => {
  let backend: DemoBackend;
  const call = (method: string, path: string, body?: unknown, authorization: string | null = "Bearer demo-token-1") =>
    backend.handle({ method, path, body, authorization, params: {} });

  beforeEach(() => backend = new DemoBackend());

  it("supports a public sample and rejects duplicate decisions", () => {
    const path = "/public/quotes/demo-sample";
    expect(call("GET", path, undefined, null).status).toBe(200);
    expect(call("POST", path + "/reject", { reason: "Não" }, null).body).toEqual(jasmine.objectContaining({ decision: "REJECTED" }));
    const snapshot = backend.quoteSnapshot();
    expect(snapshot).not.toBeNull();
    backend = new DemoBackend();
    backend.restoreQuoteSnapshot(snapshot!);
    expect(call("GET", path, undefined, null).body).toEqual(jasmine.objectContaining({ decision: "REJECTED" }));
    expect(call("POST", path + "/reject", null, null).status).toBe(200);
    expect(call("POST", path + "/approve", null, null).status).toBe(409);
    expect(call("GET", "/public/quotes/invalid", null, null).status).toBe(404);
  });

  it("rate limits invalid public requests", () => {
    for (let attempt = 0; attempt < 10; attempt++) {
      expect(call("GET", "/public/quotes/invalid", null, null).status).toBe(404);
    }
    const blocked = call("GET", "/public/quotes/demo-sample", null, null);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers?.["Retry-After"])).toBeGreaterThan(0);
  });

  it("defaults client notifications to true and respects opt-out", () => {
    const created = call("POST", "/clients", { name: "Cliente", email: "quote-test@example.com" });
    expect(created.body).toEqual(jasmine.objectContaining({ emailNotifications: true }));
    const client = call("PUT", "/clients/1", { name: "Carlos", emailNotifications: false });
    expect(client.body).toEqual(jasmine.objectContaining({ emailNotifications: false }));
    const order = call("POST", "/service-orders", {
      clientId: 1, vehicleId: 1, items: [{ type: "SERVICE", description: "Teste", quantity: 1, unitPrice: 100 }],
    }).body as ServiceOrder;
    const path = `/service-orders/${order.id}`;
    expect(call("POST", path + "/quote-link").body).toEqual(jasmine.objectContaining({ emailSent: false }));
    call("POST", path + "/approval");
    call("PATCH", path + "/status", { status: "IN_PROGRESS" });
    expect(call("PATCH", path + "/status", { status: "COMPLETED" }).body)
      .toEqual(jasmine.objectContaining({ completionNotifiedAt: null }));
  });

  it("generates, revokes and decides an order link with no session", () => {
    const created = call("POST", "/service-orders", {
      clientId: 1, vehicleId: 1, items: [{ type: "SERVICE", description: "Teste", quantity: 1, unitPrice: 100 }],
    });
    const order = created.body as ServiceOrder;
    const path = `/service-orders/${order.id}/quote-link`;
    expect(call("GET", path).status).toBe(404);
    expect(call("POST", path, null, "Bearer demo-token-3").status).toBe(403);
    const first = call("POST", path);
    expect(first.status).toBe(201);
    const firstToken = (first.body as QuoteLink).link.split("/").pop();
    const second = call("POST", path, null, "Bearer demo-token-2");
    const token = (second.body as QuoteLink).link.split("/").pop();
    expect(call("GET", `/public/quotes/${firstToken}`, null, null).status).toBe(404);
    const snapshot = backend.quoteSnapshot();
    backend = new DemoBackend();
    backend.restoreQuoteSnapshot(snapshot!);
    const publicPath = `/public/quotes/${token}`;
    const quote = call("GET", publicPath, null, null).body as PublicQuote;
    expect(quote.orderNumber).toBe(order.id!);
    expect(quote.total).toBe(100);
    expect(call("POST", publicPath + "/approve", null, null).status).toBe(200);
    expect(call("GET", path).body).toEqual(jasmine.objectContaining({ status: "APPROVED" }));
    expect(call("GET", `/service-orders/${order.id}`).body).toEqual(jasmine.objectContaining({ status: "OPEN" }));
    expect(call("PATCH", `/service-orders/${order.id}/status`, { status: "IN_PROGRESS" }).status).toBe(200);
    expect(call("PATCH", `/service-orders/${order.id}/status`, { status: "COMPLETED" }).body)
      .toEqual(jasmine.objectContaining({ completionNotifiedAt: jasmine.any(String) }));
  });
  it("persists addendum snapshots and approves only pending items through the link", () => {
    const order = call("POST", "/service-orders", {
      clientId: 1, vehicleId: 1, items: [{ type: "SERVICE", description: "Teste", quantity: 1, unitPrice: 100 }],
    }).body as ServiceOrder;
    const path = `/service-orders/${order.id}`;
    call("POST", path + "/approval");
    call("PATCH", path + "/status", { status: "IN_PROGRESS" });
    call("POST", "/products/1/stock", { type: "ADJUSTMENT", quantity: 5 });
    call("POST", path + "/items", { type: "PART", productId: 1, description: "Óleo", quantity: 2, unitPrice: 50 });
    const link = call("POST", path + "/quote-link").body as QuoteLink;
    const publicPath = `/public/quotes/${link.link.split("/").pop()}`;
    const snapshot = backend.quoteSnapshot();
    backend = new DemoBackend();
    backend.restoreQuoteSnapshot(snapshot!);
    const quote = call("GET", publicPath, null, null).body as PublicQuote;
    expect(quote.addendum).toBeTrue();
    expect(quote.items.map(item => item.pendingApproval)).toEqual([false, true]);
    expect(call("POST", publicPath + "/approve", null, null).status).toBe(200);
    expect(call("POST", publicPath + "/approve", null, null).status).toBe(200);
    expect(call("POST", publicPath + "/reject", null, null).status).toBe(409);
    expect(call("GET", path).body).toEqual(jasmine.objectContaining({ status: "IN_PROGRESS", approvedTotal: 200, hasPendingAddendum: false }));
    expect(call("GET", "/products/1").body).toEqual(jasmine.objectContaining({ stockQuantity: 3 }));
    expect(call("GET", path + "/decisions").body).toEqual([
      jasmine.objectContaining({ scope: "ORDER", channel: "STAFF" }),
      jasmine.objectContaining({ scope: "ADDENDUM", channel: "LINK" }),
    ]);
  });

  it("returns a generic stock error and permits rejection of the pending addendum", () => {
    const order = call("POST", "/service-orders", {
      clientId: 1, vehicleId: 1, items: [{ type: "SERVICE", description: "Teste", quantity: 1, unitPrice: 100 }],
    }).body as ServiceOrder;
    const path = `/service-orders/${order.id}`;
    call("POST", path + "/approval");
    call("POST", "/products/1/stock", { type: "ADJUSTMENT", quantity: 0 });
    call("POST", path + "/items", { type: "PART", productId: 1, description: "Óleo", quantity: 2, unitPrice: 50 });
    const link = call("POST", path + "/quote-link").body as QuoteLink;
    const publicPath = `/public/quotes/${link.link.split("/").pop()}`;
    const response = call("POST", publicPath + "/approve", null, null);
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: "Algum item do orçamento está indisponível no momento. Entre em contato com a oficina." });
    expect(call("POST", publicPath + "/reject", { reason: "Não" }, null).status).toBe(200);
    expect(call("GET", path).body).toEqual(jasmine.objectContaining({ status: "OPEN", totalAmount: 100, hasPendingAddendum: false }));
  });

});
