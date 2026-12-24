import { agendaCounts, buildAgenda } from "./demo-agenda";
import { createDemoDatabase } from "./demo-data";
import { DemoBackend } from "./demo-backend";

describe("demo agenda", () => {
  it("includes empty days and hides other mechanics' orders and prices", () => {
    const db = createDemoDatabase();
    db.orders = [
      { id: 1, clientId: 1, vehicleId: 1, status: "OPEN", responsibleId: 3, expectedDeliveryAt: "2026-12-01T12:00:00", reportedProblem: "a".repeat(150), totalAmount: 100 },
      { id: 2, clientId: 1, vehicleId: 1, status: "OPEN", responsibleId: 4, expectedDeliveryAt: "2026-12-01T13:00:00" },
      { id: 3, clientId: 1, vehicleId: 1, status: "OPEN", responsibleId: 3 },
    ];
    const result = buildAgenda(db, db.users[2], "2026-12-01", "2026-12-02");
    expect(result.days[0].orders.map(order => order.id)).toEqual([1]);
    expect(result.days[0].orders[0].reportedProblem?.length).toBe(120);
    expect(result.days[0].orders[0].totalAmount).toBeUndefined();
    expect(result.days[1].orders).toEqual([]);
    expect(agendaCounts(db, db.users[2]).unscheduledCount).toBe(1);
  });

  it("validates required dates and maximum periods", () => {
    const db = createDemoDatabase();
    expect(() => buildAgenda(db, db.users[0], undefined, undefined)).toThrowError("As datas inicial e final da agenda são obrigatórias");
    expect(() => buildAgenda(db, db.users[0], "2026-01-01", "2026-04-01")).toThrowError("O período da agenda não pode exceder 62 dias");
  });

  it("exposes dashboard counts for every role and validates the order delivery period", () => {
    const backend = new DemoBackend();
    const call = (path: string, params: Record<string, string>, user: number) =>
      backend.handle({ method: "GET", path, params, body: undefined, authorization: `Bearer demo-token-${user}` });
    for (const user of [1, 2, 3]) {
      expect(call("/dashboard/summary", {}, user).body).toEqual(jasmine.objectContaining({
        agenda: jasmine.objectContaining({ deliveriesToday: jasmine.any(Number), overdueCount: jasmine.any(Number), unscheduledCount: jasmine.any(Number) }),
      }));
    }
    expect(call("/service-orders", { expectedFrom: "2026-12-02", expectedTo: "2026-12-01" }, 1).body)
      .toEqual({ message: "A data inicial de entrega prevista não pode ser posterior à data final" });
  });
});
