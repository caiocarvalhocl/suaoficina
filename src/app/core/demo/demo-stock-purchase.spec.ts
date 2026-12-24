import { purchaseDetails, validatePurchase, weightedCost } from "./demo-stock-purchase";
import { DemoBackend } from "./demo-backend";

describe("demo stock purchase", () => {
  it("calculates weighted cost and rejects invalid purchase details", () => {
    expect(weightedCost({ name: "Peça", costPrice: 10, salePrice: 30, stockQuantity: 10 }, 5, 20)).toBe(13.33);
    expect(validatePurchase({ unitCost: 0 })["unitCost"]).toBe("Custo unitário deve ser maior que zero");
    expect(() => purchaseDetails({ type: "OUT", supplierId: 1 }, [])).toThrowError("Fornecedor, custo e documento só valem em entradas");
    expect(() => purchaseDetails({ type: "IN", supplierId: 1 }, [{ id: 1, name: "Teste", active: false }])).toThrowError("Fornecedor inativo");
  });

  it("forbids supplier filters for mechanics", () => {
    const backend = new DemoBackend();
    const result = backend.handle({ method: "GET", path: "/products/1/stock/history", params: { supplierId: "1" }, body: undefined, authorization: "Bearer demo-token-3" });
    expect(result.status).toBe(403);
  });

  it("updates the product cost and hides purchase details for mechanics", () => {
    const backend = new DemoBackend();
    const call = (method: string, path: string, body?: unknown, user = 1) =>
      backend.handle({ method, path, body, params: {}, authorization: `Bearer demo-token-${user}` });
    const product = call("GET", "/products/1").body as import("../services/product.service").Product;
    const cost = weightedCost(product, 5, 20);
    expect(call("POST", "/products/1/stock", { type: "IN", quantity: 5, supplierId: 1, unitCost: 20, invoiceNumber: "NF-1" }).body)
      .toEqual(jasmine.objectContaining({ supplierId: 1, unitCost: 20, costPriceBefore: product.costPrice, costPriceAfter: cost }));
    expect(call("GET", "/products/1").body).toEqual(jasmine.objectContaining({ costPrice: cost }));
    const history = call("GET", "/products/1/stock/history", undefined, 3).body as { content: { unitCost: number | null; supplierId: number | null }[] };
    expect(history.content.every(movement => movement.unitCost === null && movement.supplierId === null)).toBeTrue();
  });
});
