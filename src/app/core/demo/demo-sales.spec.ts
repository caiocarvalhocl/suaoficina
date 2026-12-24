import { DemoBackend } from "./demo-backend";
import type { Sale } from "../services/sale.service";
import type { Product } from "../services/product.service";

describe("demo sales", () => {
  let backend: DemoBackend;
  beforeEach(() => backend = new DemoBackend());
  const call = (method: string, path: string, body?: unknown, user = 1, key?: string) => backend.handle({ method, path, body, params: {}, authorization: `Bearer demo-token-${user}`, idempotencyKey: key });

  it("uses product prices, supports idempotency and restores stock on cancellation", () => {
    const product = (call("GET", "/products").body as { content: Product[] }).content.find(p => p.active && p.stockQuantity > 0)!;
    const body = { items: [{ productId: product.id, quantity: 1, unitPrice: 1 }], payments: [{ method: "PIX", amount: product.salePrice }] };
    expect(call("POST", "/sales", body, 3).status).toBe(403);
    const response = call("POST", "/sales", body, 2, "test-sale");
    expect(response.status).toBe(201);
    const sale = response.body as Sale;
    expect(sale.totalAmount).toBe(product.salePrice);
    expect(call("POST", "/sales", body, 2, "test-sale").status).toBe(200);
    expect(call("POST", "/sales", { ...body, notes: "Outra" }, 2, "test-sale").status).toBe(409);
    const path = `/sales/${sale.id}/cancel`;
    expect(call("POST", path, { reason: "Teste" }, 2).status).toBe(403);
    const cancelled = call("POST", path, { reason: "Teste" }).body as Sale;
    expect(cancelled.payments.every(payment => payment.reversed)).toBeTrue();
    expect((call("GET", `/products/${product.id}`).body as Product).stockQuantity).toBe(product.stockQuantity);
    expect(call("POST", path, { reason: "Teste" }).body).toEqual({ message: "Venda já cancelada" });
  });

  it("rejects invalid payments without changing stock", () => {
    const product = call("GET", "/products/1").body as Product;
    const items = [{ productId: 1, quantity: 1 }];
    expect(call("POST", "/sales", { items, payments: [{ method: "CARD", amount: product.salePrice }] }).body).toEqual({ message: "Informe cartão de crédito ou débito" });
    expect(call("POST", "/sales", { items, payments: [{ method: "PIX", amount: 1 }] }).body).toEqual({ message: "A soma dos pagamentos deve ser igual ao total da venda" });
    expect((call("GET", "/products/1").body as Product).stockQuantity).toBe(product.stockQuantity);
  });

  it("rejects excess stock and invalid discounts atomically", () => {
    const product = call("GET", "/products/1").body as Product;
    const quantity = product.stockQuantity + 1;
    const response = call("POST", "/sales", { items: [{ productId: 1, quantity }], payments: [{ method: "PIX", amount: Math.round(product.salePrice * quantity * 100) / 100 }] });
    expect(response.body).toEqual({ message: `Estoque insuficiente. Disponível: ${product.stockQuantity}` });
    expect(call("POST", "/sales", { items: [{ productId: 1, quantity: 1 }], discountAmount: product.salePrice + 1, payments: [{ method: "PIX", amount: 1 }] }).status).toBe(400);
    expect((call("GET", "/products/1").body as Product).stockQuantity).toBe(product.stockQuantity);
  });
});
