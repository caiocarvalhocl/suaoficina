import { DemoBackend } from "./demo-backend";
import { localDay } from "./demo-payables";
import type { DailyCashReport } from "../services/report.service";
import type { Sale } from "../services/sale.service";
import type { ReceiptsReport, DelinquencyReport, RevenueReport } from "../services/report.service";

describe("demo financial reports", () => {
  const call = (backend: DemoBackend, path: string, user: number, params = {}) => backend.handle({ method: "GET", path, params, body: undefined, authorization: `Bearer demo-token-${user}` });

  it("limits financial reports and masks payable figures for operators", () => {
    const backend = new DemoBackend();
    expect(call(backend, "/reports/receipts", 2).status).toBe(403);
    expect(call(backend, "/reports/delinquency", 3).status).toBe(403);
    expect(call(backend, "/reports/daily-cash", 3).status).toBe(403);
    const admin = call(backend, "/reports/daily-cash", 1).body as DailyCashReport;
    expect(admin.payablesPaidTotal).toBe(400);
    expect(admin.salesTotal).toBeGreaterThan(0);
    expect(call(backend, "/reports/daily-cash", 2).body).toEqual(jasmine.objectContaining({ payablesPaidTotal: null, payablesByMethod: null, balance: null, totalReceived: admin.totalReceived }));
    expect(call(backend, "/reports/daily-cash", 1, { date: localDay(1) }).body).toEqual({ message: "Data não pode ser futura" });
    expect(call(backend, "/reports/delinquency", 1, { minDaysOverdue: "-1" }).body).toEqual({ message: "O mínimo de dias em atraso não pode ser negativo" });
  });

  it("removes cancelled sales from receipts and revenue and records their reversals", () => {
    const backend = new DemoBackend();
    const period = { startDate: localDay(), endDate: localDay() };
    const before = call(backend, "/reports/receipts", 1, period).body as ReceiptsReport;
    const sales = (call(backend, "/sales", 1).body as { content: Sale[] }).content;
    const sale = sales[0];
    expect(backend.handle({ method: "POST", path: `/sales/${sale.id}/cancel`, params: {}, body: { reason: "Teste" }, authorization: "Bearer demo-token-1" }).status).toBe(200);
    const after = call(backend, "/reports/receipts", 1, period).body as ReceiptsReport;
    expect(after.salesTotal).toBeCloseTo((before.salesTotal ?? 0) - sale.totalAmount, 2);
    expect(after.reversedTotal).toBeCloseTo(before.reversedTotal + sale.totalAmount, 2);
    const revenue = call(backend, "/reports/revenue", 1, period).body as RevenueReport;
    expect(revenue.salesCount).toBe(1);
    expect(revenue.combinedRevenue).toBeCloseTo(revenue.totalRevenue + (revenue.salesRevenue ?? 0), 2);
    const debts = call(backend, "/reports/delinquency", 1, { size: "1" }).body as DelinquencyReport;
    expect(debts.content.length).toBe(1);
    expect(debts.totalBalance).toBeGreaterThanOrEqual(debts.content[0].balance);
    expect(debts.clientCount).toBeGreaterThan(0);
  });
});
