import { checklist, updateMechanicChecklist, validateChecklist } from "./demo-checklist";
import type { ServiceOrder } from "../services/service-order.service";

describe("demo checklist", () => {
  it("validates limits and preserves optional checklist values", () => {
    expect(validateChecklist({ warrantyDays: 3651 })["warrantyDays"]).toBe("Garantia deve ter no máximo 3650 dias");
    expect(validateChecklist({ reportedProblem: "a".repeat(1001) })["reportedProblem"]).toBe("Defeito relatado deve ter no máximo 1000 caracteres");
    expect(checklist({ fuelLevel: "HALF", warrantyDays: 90 }).fuelLevel).toBe("HALF");
  });

  it("restricts mechanics to problem and fuel", () => {
    const order: ServiceOrder = { clientId: 1, vehicleId: 1, responsibleId: 3 };
    updateMechanicChecklist(order, { clientId: 1, vehicleId: 1, responsibleId: 3, reportedProblem: "Ruído" });
    expect(order.reportedProblem).toBe("Ruído");
    expect(() => updateMechanicChecklist(order, { clientId: 1, vehicleId: 1, responsibleId: 3, warrantyDays: 30 }))
      .toThrowError("O mecânico só pode editar o defeito relatado e o nível de combustível");
  });
});
