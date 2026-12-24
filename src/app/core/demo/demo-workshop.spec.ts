import { DemoBackend } from "./demo-backend";
import { FORBIDDEN_MESSAGE } from "./demo-permissions";
import { isValidDocument } from "../../shared/utils/document.util";
import { validateWorkshop, DEMO_WORKSHOP } from "./demo-workshop";
import { EMPTY_WORKSHOP } from "../config/workshop";

describe("demo workshop", () => {
  let backend: DemoBackend;
  const call = (method: string, body?: unknown, authorization = "Bearer demo-token-1") =>
    backend.handle({ method, path: "/workshop", params: {}, body, authorization });

  beforeEach(() => backend = new DemoBackend());

  it("allows authenticated reads and seeds a fictitious workshop", () => {
    for (const id of [1, 2, 3]) {
      const response = call("GET", undefined, `Bearer demo-token-${id}`);
      expect(response.status).toBe(200);
      expect(response.body).toEqual(jasmine.objectContaining({ name: "SuaOficina Oficina Demo" }));
    }
    expect(call("GET", undefined, "").status).toBe(401);
  });

  it("normalizes and persists the singleton", () => {
    const response = call("PUT", { name: " Oficina ", document: "11.222.333/0001-81", city: " " });
    expect(response.status).toBe(200);
    expect(response.body).toEqual(jasmine.objectContaining({ ...EMPTY_WORKSHOP, name: "Oficina", document: "11222333000181", fiscalEnvironment: "SIMULACAO" }));
    expect(call("GET").body).toEqual(response.body);
    backend.reset();
    expect(call("GET").body).not.toEqual(response.body);
  });

  it("normalizes alphanumeric CNPJ and rejects letters in check digits", () => {
    const response = call("PUT", { name: "Oficina", document: "12.abc.345/01de-35" });
    expect(response.status).toBe(200);
    expect(response.body).toEqual(jasmine.objectContaining({ document: "12ABC34501DE35" }));
    expect(call("PUT", { name: "Oficina", document: "12ABC34501DE3A" }).status).toBe(400);
    expect(call("GET").body).toEqual(response.body);
  });

  it("validates fields without changing saved data", () => {
    const before = call("GET").body;
    const result = call("PUT", { name: " ", document: "123", email: "invalid", state: "XX", phone: "1".repeat(21), city: "a".repeat(81), address: "a".repeat(201) });
    expect(result.status).toBe(400);
    expect(result.body).toEqual(jasmine.objectContaining({
      errors: jasmine.objectContaining({ name: jasmine.any(String), document: jasmine.any(String), email: jasmine.any(String),
        state: jasmine.any(String), phone: jasmine.any(String), city: jasmine.any(String), address: jasmine.any(String) }),
    }));
    expect(call("GET").body).toEqual(before);
  });

  it("validates check digits and preserves unchanged legacy documents", () => {
    expect(isValidDocument(DEMO_WORKSHOP.document ?? "")).toBeTrue();
    const document = "11222333000182";
    const result = call("PUT", { name: "Oficina", document });
    expect(result.status).toBe(400);
    expect(result.body).toEqual(jasmine.objectContaining({ message: "CPF ou CNPJ inválido" }));
    expect(validateWorkshop({ ...DEMO_WORKSHOP, document }, document)).toEqual({});
    backend["workshop"].document = document;
    const unchanged = call("PUT", { name: "Outra oficina", document });
    expect(unchanged.status).toBe(200);
    expect(unchanged.body).toEqual(jasmine.objectContaining({ name: "Outra oficina", document }));
  });

  it("blocks writes from operators and mechanics", () => {
    for (const id of [2, 3]) {
      const response = call("PUT", { name: "Outra" }, `Bearer demo-token-${id}`);
      expect(response.status).toBe(403);
      expect(response.body).toEqual({ message: FORBIDDEN_MESSAGE });
    }
  });

  it("rejects lowercase states and punctuation-only documents", () => {
    expect(call("PUT", { name: "Oficina" }).status).toBe(200);
    const result = call("PUT", { name: "Oficina", state: "sp", document: "..." });
    expect(result.status).toBe(400);
    expect(result.body).toEqual(jasmine.objectContaining({
      errors: jasmine.objectContaining({ state: "UF inválida", document: "CPF ou CNPJ inválido" }),
    }));
  });
});

