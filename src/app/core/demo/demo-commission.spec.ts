import { commissionFor, commissionSummary, snapshotCommission, validateCommission, type DemoOrder } from "./demo-commission";
import { createDemoDatabase } from "./demo-data";
import { DemoBackend } from "./demo-backend";

describe("demo commission", () => {
  it("validates percentages and restricts them to mechanics", () => {
    expect(validateCommission({ commissionPercent: 101 })["commissionPercent"]).toBe("Comissão deve ser menor ou igual a 100");
    expect(() => commissionFor({ role: "OPERADOR", commissionPercent: 10 })).toThrowError("Comissão é permitida apenas para mecânicos");
  });

  it("snapshots percentages and totals rounded commissions per order", () => {
    const db = createDemoDatabase();
    const order: DemoOrder = { clientId: 1, vehicleId: 1, responsibleId: 3 };
    db.users[2].commissionPercent = 10;
    snapshotCommission(order, db.users);
    db.users[2].commissionPercent = 20;
    expect(commissionSummary([order, { ...order, commissionSnapshotted: false }], db.users, () => 105))
      .toEqual({ commissionPercent: null, commissionAmount: 0.32 });
  });

  it("allows only admin management and hides the mechanic's own commission", () => {
    const backend = new DemoBackend();
    const call = (method: string, path: string, body?: unknown, user = 1) =>
      backend.handle({ method, path, body, params: {}, authorization: `Bearer demo-token-${user}` });
    const body = { name: "Mecânico Demo", email: "mecanico@suaoficina.example", role: "MECANICO", commissionPercent: 12.5 };
    expect(call("PUT", "/users/3", body, 2).status).toBe(403);
    expect(call("PUT", "/users/3", body).status).toBe(200);
    expect(call("GET", "/users/3").body).toEqual(jasmine.objectContaining({ commissionPercent: 12.5 }));
    expect((call("GET", "/users/me", undefined, 3).body as { commissionPercent?: number }).commissionPercent).toBeUndefined();
  });
});
