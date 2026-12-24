import {
  acceptsPayments,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHOD_OPTIONS,
  PAYMENT_STATUS_FILTER_OPTIONS,
} from "./payment.util";

describe("payment.util", () => {
  it("labels every payment method in Portuguese", () => {
    expect(PAYMENT_METHOD_LABELS).toEqual({ CASH: "Dinheiro", PIX: "Pix", CARD: "Cartão", CREDIT_CARD: "Cartão de crédito", DEBIT_CARD: "Cartão de débito" });
  });

  it("offers the four current methods as dropdown options", () => {
    expect(PAYMENT_METHOD_OPTIONS.map((o) => o.value)).toEqual(["CASH", "PIX", "CREDIT_CARD", "DEBIT_CARD"]);
  });

  it("accepts advances only on approved active orders and completed orders", () => {
    const order = { clientId: 1, vehicleId: 1, approvedAt: "2026-12-01T12:00:00" };
    for (const status of ["OPEN", "IN_PROGRESS", "WAITING_PARTS", "COMPLETED"] as const) {
      expect(acceptsPayments({ ...order, status })).toBeTrue();
    }
    for (const status of ["QUOTE", "CANCELLED", "REJECTED"] as const) {
      expect(acceptsPayments({ ...order, status })).toBeFalse();
    }
    expect(acceptsPayments({ clientId: 1, vehicleId: 1, status: "OPEN" })).toBeFalse();
  });

  it("starts the status filter with the option for every payment status", () => {
    expect(PAYMENT_STATUS_FILTER_OPTIONS.map((o) => o.value)).toEqual([
      null,
      "UNPAID",
      "PARTIAL",
      "PAID",
    ]);
  });
});
