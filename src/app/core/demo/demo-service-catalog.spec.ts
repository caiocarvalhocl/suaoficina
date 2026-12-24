import { DemoBackend } from "./demo-backend";
import { resolveCatalogItem } from "./demo-service-catalog";
import { createDemoDatabase } from "./demo-data";

describe("demo service catalog", () => {
  let backend: DemoBackend;
  const call = (method: string, path: string, body?: unknown, user = 1) =>
    backend.handle({ method, path, body, params: {}, authorization: `Bearer demo-token-${user}` });
  beforeEach(() => { backend = new DemoBackend(); });

  it("allows mechanic reads but hides inactive items", () => {
    expect(call("GET", "/service-catalog/1", undefined, 3).status).toBe(200);
    expect(call("PATCH", "/service-catalog/1/toggle-status", {}, 3).status).toBe(403);
    expect(call("PATCH", "/service-catalog/1/toggle-status", {}, 2).status).toBe(200);
    expect(call("GET", "/service-catalog/1", undefined, 3).status).toBe(404);
  });

  it("uses catalog snapshots and refuses mechanic price changes", () => {
    const db = createDemoDatabase();
    const request = { type: "SERVICE" as const, serviceCatalogId: 1, quantity: 1, description: "", unitPrice: 35 };
    expect(resolveCatalogItem(request, db.serviceCatalog, db.users[2]).description).toBe("Troca de óleo");
    expect(() => resolveCatalogItem({ ...request, unitPrice: 1 }, db.serviceCatalog, db.users[2]))
      .toThrowError("O preço de serviços do catálogo não pode ser alterado pelo mecânico");
  });

  it("snapshots catalog fields on an order and keeps them after catalog edits", () => {
    const result = call("POST", "/service-orders", { clientId: 1, vehicleId: 1, items: [{ type: "SERVICE", serviceCatalogId: 1, quantity: 1 }] });
    expect(result.status).toBe(201);
    const order = result.body as import("../services/service-order.service").ServiceOrder;
    expect(order.items?.[0]).toEqual(jasmine.objectContaining({ serviceCatalogId: 1, description: "Troca de óleo", unitPrice: 35 }));
    expect(call("PUT", "/service-catalog/1", { name: "Troca de óleo premium", defaultPrice: 80 }).status).toBe(200);
    const stored = call("GET", `/service-orders/${order.id}`).body as import("../services/service-order.service").ServiceOrder;
    expect(stored.items?.[0].unitPrice).toBe(35);
    expect(stored.items?.[0].description).toBe("Troca de óleo");
  });
});
