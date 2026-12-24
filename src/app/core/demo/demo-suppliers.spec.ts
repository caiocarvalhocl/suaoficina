import { DemoBackend } from "./demo-backend";
import type { Supplier } from "../services/supplier.service";

describe("demo suppliers", () => {
  let backend: DemoBackend;
  const call = (method: string, path = "/suppliers", body?: unknown, user = 1) =>
    backend.handle({ method, path, body, params: {}, authorization: `Bearer demo-token-${user}` });

  beforeEach(() => { backend = new DemoBackend(); });

  it("allows staff and forbids mechanics", () => {
    expect(call("GET", "/suppliers", undefined, 3).status).toBe(403);
    expect(call("POST", "/suppliers", { name: "Fornecedor teste" }, 2).status).toBe(201);
    expect(call("GET", "/suppliers/count").body).toEqual({ count: 4 });
  });

  it("validates documents and prevents duplicate active names", () => {
    expect(call("POST", "/suppliers", { name: "Teste", document: "11111111111" }).body).toEqual({ message: "CPF ou CNPJ inválido" });
    const supplier = call("POST", "/suppliers", { name: "Teste" }).body as Supplier;
    expect(call("POST", "/suppliers", { name: " teste " }).body).toEqual({ message: "Já existe um fornecedor ativo com este nome" });
    expect(call("PATCH", `/suppliers/${supplier.id}/toggle-status`).status).toBe(200);
    expect(call("POST", "/suppliers", { name: "Teste" }).status).toBe(201);
    expect(call("PATCH", `/suppliers/${supplier.id}/toggle-status`).status).toBe(400);
  });

  it("accepts alphanumeric CNPJ and prevents reuse even after deactivation", () => {
    const result = call("POST", "/suppliers", { name: "Alpha", document: "12abc34501de35" });
    expect(result.status).toBe(201);
    const supplier = result.body as Supplier;
    expect(supplier.document).toBe("12.ABC.345/01DE-35");
    call("PATCH", `/suppliers/${supplier.id}/toggle-status`);
    expect(call("POST", "/suppliers", { name: "Beta", document: "12.ABC.345/01DE-35" }).body)
      .toEqual({ message: "CPF ou CNPJ já cadastrado em outro fornecedor" });
  });
});
