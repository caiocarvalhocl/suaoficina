import { buildMechanicReport } from "./demo-mechanic-report";
import { DemoUser } from "./demo-data";
import { ServiceOrder } from "../services/service-order.service";

describe("demo mechanic report", () => {
  const user: DemoUser = { id: 1, name: "Mecânico", email: "a@b.com", password: "", role: "ADMIN", canReversePayments: false };
  const order: ServiceOrder = {
    clientId: 1, vehicleId: 1, status: "COMPLETED", responsibleId: 1, responsibleName: "Mecânico",
    createdAt: "2026-12-01T06:00:00", approvedAt: "2026-12-01T08:00:00", completedAt: "2026-12-01T10:30:00",
    servicesAmount: 100, partsAmount: 50, totalAmount: 140,
  };
  const orders = [order, { ...order, responsibleId: null, responsibleName: null, approvedAt: null }, { ...order, status: "OPEN" } as ServiceOrder];

  it("groups completed orders and calculates totals", () => {
    const result = buildMechanicReport(orders, user, "2026-12-01", "2026-12-02");
    expect(result.mechanics.length).toBe(2);
    expect(result.totals).toEqual({ completedOrders: 2, laborRevenue: 186.66, partsRevenue: 93.34, totalRevenue: 280, averageCompletionHours: 2.5 });
    expect(result.mechanics[1].mechanicName).toBe("Sem mecânico responsável");
  });

  it("hides money for staff and filters mechanics", () => {
    const operator = buildMechanicReport(orders, { ...user, role: "OPERADOR" }, "2026-12-01", "2026-12-02");
    expect(operator.totals.totalRevenue).toBeNull();
    expect(operator.mechanics.length).toBe(2);
    const mechanic = buildMechanicReport(orders, { ...user, role: "MECANICO" }, "2026-12-01", "2026-12-02");
    expect(mechanic.mechanics.length).toBe(1);
    expect(mechanic.totals.completedOrders).toBe(1);
    expect(mechanic.mechanics[0].laborRevenue).toBeNull();
  });

  it("validates periods and handles empty data", () => {
    expect(() => buildMechanicReport(orders, user, "2026-12-02", "2026-12-01")).toThrow();
    expect(buildMechanicReport([], user, "2026-12-01", "2026-12-02").totals.averageCompletionHours).toBeNull();
  });
});
