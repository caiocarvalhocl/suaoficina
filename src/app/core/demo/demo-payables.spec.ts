import { DemoBackend } from "./demo-backend";
import { localDay } from "./demo-payables";
import type { Payable, PayableSummary } from "../services/payable.service";

describe("demo payables", () => {
  let backend: DemoBackend;
  beforeEach(() => backend = new DemoBackend());
  const call = (method: string, path: string, body?: unknown, user = 1, params = {}) => backend.handle({ method, path, body, params, authorization: `Bearer demo-token-${user}` });

  it("restricts accounts to administrators and derives overdue balances", () => {
    expect(call("GET", "/payables", undefined, 2).status).toBe(403);
    expect(call("GET", "/payables/summary", undefined, 3).status).toBe(403);
    const summary = call("GET", "/payables/summary").body as PayableSummary;
    expect(summary.overdueCount).toBe(1);
    expect(summary.overdueTotal).toBe(200);
    expect(call("GET", "/payables", undefined, 1, { overdue: "true" }).body).toEqual(jasmine.objectContaining({ totalElements: 1 }));
  });

  it("pays once with actual amount and rejects future and legacy payments", () => {
    const response = call("POST", "/payables", { description: "Conta teste", amount: 150, dueDate: localDay() });
    expect(response.status).toBe(201);
    const path = `/payables/${(response.body as Payable).id}`;
    expect(call("POST", `${path}/pay`, { paymentMethod: "CARD" }).body).toEqual({ message: "Informe cartão de crédito ou débito" });
    expect(call("POST", `${path}/pay`, { paymentMethod: "PIX", paidAt: `${localDay(1)}T12:00:00` }).body).toEqual({ message: "A data do pagamento não pode ser futura" });
    expect(call("POST", `${path}/pay`, { paymentMethod: "PIX", paidAmount: 140 }).body).toEqual(jasmine.objectContaining({ status: "PAID", paidAmount: 140, overdue: false }));
    expect(call("POST", `${path}/pay`, { paymentMethod: "PIX" }).body).toEqual({ message: "Conta já paga" });
    expect(call("PUT", path, {}).body).toEqual({ message: "Conta já paga ou cancelada não pode ser alterada" });
  });

  it("validates required fields, filters by supplier and prevents repeated cancellation", () => {
    const invalid = call("POST", "/payables", {});
    expect(invalid.status).toBe(400);
    expect(invalid.body).toEqual(jasmine.objectContaining({ errors: { description: "Descrição é obrigatória", amount: "Valor é obrigatório", dueDate: "Data de vencimento é obrigatória" } }));
    expect(call("GET", "/payables", undefined, 1, { supplierId: "1", search: "peças" }).body).toEqual(jasmine.objectContaining({ totalElements: 1 }));
    const cancelled = call("POST", "/payables/1/cancel", { reason: "Desistência" });
    expect(cancelled.body).toEqual(jasmine.objectContaining({ status: "CANCELLED", cancellationReason: "Desistência" }));
    expect(call("POST", "/payables/1/pay", { paymentMethod: "PIX" }).body).toEqual({ message: "Conta cancelada não pode ser paga" });
    expect(call("POST", "/payables/1/cancel", {}).body).toEqual({ message: "Conta já paga ou cancelada não pode ser cancelada" });
  });
});
