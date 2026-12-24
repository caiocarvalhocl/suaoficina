import { DemoBackend } from "./demo-backend";
import { createDemoDatabase } from "./demo-data";
import { fiscalReadiness, normalizeFiscal, searchMunicipalities, validateFiscal } from "./demo-fiscal";
import { DEMO_WORKSHOP } from "./demo-workshop";

describe("demo fiscal", () => {
  it("searches municipalities by UF and accent-insensitive name", () => {
    expect(searchMunicipalities("RS", "porto", 20)).toEqual([{ code: "4314902", name: "Porto Alegre", state: "RS" }]);
    expect(searchMunicipalities("SP", "sao paulo", 20)[0].code).toBe("3550308");
    expect(searchMunicipalities("RS", "", 1).length).toBe(1);
    expect(() => searchMunicipalities("XX", "", 20)).toThrowError("UF inválida");
    expect(() => searchMunicipalities("RS", "", 51)).toThrowError("Limite deve estar entre 1 e 50");
    expect(normalizeFiscal({ ncm: "1234.56.78", zipCode: "12345-678", commercialUnit: " un " })).toEqual({ ncm: "12345678", zipCode: "12345678", commercialUnit: "UN" });
  });

  it("validates formats and rejects an inconsistent municipality", () => {
    expect(validateFiscal({ ncm: "123", mei: "x" })).toEqual({ ncm: "NCM deve ter 8 dígitos", mei: "MEI inválido" });
    expect(validateFiscal({ cityCode: "4314902", state: "RS", origin: 0, mei: false })).toEqual({});
    expect(() => validateFiscal({ cityCode: "0000000", state: "SP" })).toThrowError("Município não encontrado no catálogo IBGE");
    expect(() => validateFiscal({ cityCode: "4314902", state: "SP" })).toThrowError("Município não pertence à UF informada");
  });

  it("calculates readiness over current data", () => {
    const db = createDemoDatabase();
    const result = fiscalReadiness(DEMO_WORKSHOP, db);
    expect(result.workshop.ready).toBeFalse();
    const address = { street: "Rua A", number: "1", district: "Centro", city: "Porto Alegre", state: "RS", cityCode: "4314902", zipCode: "90000000" };
    const workshop = { ...DEMO_WORKSHOP, ...address, stateRegistration: "ISENTO", taxRegime: "REGIME_NORMAL" as const, serviceCode: "14.01", issRate: 0 };
    expect(fiscalReadiness(workshop, db).workshop).toEqual({ ready: true, missing: [] });
    Object.assign(db.clients[0], address, { icmsTaxpayerIndicator: "NAO_CONTRIBUINTE" });
    expect(fiscalReadiness(workshop, db).clients.ready).toBe(result.clients.ready + 1);
    expect(result.clients.total).toBe(db.clients.filter(client => client.active).length);
    expect(result.products.total).toBe(db.products.filter(product => product.active).length);
    expect(result.clients.missing.length).toBeGreaterThan(0);
    Object.assign(db.products[0], { ncm: "12345678", cest: "1234567", origin: 0, cfop: "1234", icmsCode: "00", pisCst: "01", cofinsCst: "01", commercialUnit: "UN" });
    expect(fiscalReadiness(DEMO_WORKSHOP, db).products.ready).toBe(result.products.ready + 1);
  });

  it("persists and clears optional fiscal fields in workshop and client writes", () => {
    const backend = new DemoBackend();
    const call = (path: string, method: string, body?: unknown) => backend.handle({
      path, method, body, params: {}, authorization: "Bearer demo-token-1",
    });
    const address = { street: "Rua A", number: "1", district: "Centro", city: "Porto Alegre", state: "RS", cityCode: "4314902", zipCode: "90000-000" };
    const workshop = call("/workshop", "PUT", { name: "Oficina", ...address, legalName: " Oficina Ltda ", issRate: 0, mei: false });
    expect(workshop.status).toBe(200);
    expect(workshop.body).toEqual(jasmine.objectContaining({ legalName: "Oficina Ltda", zipCode: "90000000", issRate: 0, mei: false, fiscalEnvironment: "SIMULACAO" }));
    expect(call("/workshop", "GET").body).toEqual(workshop.body);
    expect(call("/workshop", "PUT", { name: "Oficina", cityCode: "4314902", state: "SP" }).status).toBe(400);
    const client = call("/clients", "POST", { name: "Cliente", ...address, stateRegistration: "ISENTO" });
    expect(client.status).toBe(201);
    expect(client.body).toEqual(jasmine.objectContaining({ cityCode: "4314902", zipCode: "90000000", stateRegistration: "ISENTO" }));
    const id = (client.body as { id: number }).id;
    const updated = call(`/clients/${id}`, "PUT", { name: "Cliente" });
    expect(updated.body).toEqual(jasmine.objectContaining({ cityCode: null, zipCode: null, stateRegistration: null }));
  });

  it("restricts fiscal endpoints by role and validates client municipality", () => {
    const backend = new DemoBackend();
    const call = (path: string, id: number, method = "GET", body?: unknown) => backend.handle({
      path, authorization: `Bearer demo-token-${id}`, method, body, params: { state: "RS", search: "porto" },
    });
    for (const id of [1, 2, 3]) {
      expect(call("/fiscal/readiness", id).status).toBe(id === 1 ? 200 : 403);
      expect(call("/fiscal/municipalities", id).status).toBe(id === 3 ? 403 : 200);
    }
    expect(call("/clients", 1, "POST", { name: "Cliente", cityCode: "4314902", state: "SP" })).toEqual({
      status: 400, body: { message: "Município não pertence à UF informada" },
    });
    const created = call("/products", 1, "POST", { name: "Produto", salePrice: 10, stockQuantity: 1, ncm: "1234.56.78", origin: 0 });
    expect(created.status).toBe(201);
    const product = created.body as { id: number };
    for (const id of [1, 2, 3]) {
      expect(call(`/products/${product.id}`, id).body).toEqual(jasmine.objectContaining({ ncm: "12345678", origin: 0 }));
    }
    expect(call(`/products/${product.id}`, 1, "PUT", { name: "Produto", salePrice: 10, stockQuantity: 1 }).body).toEqual(jasmine.objectContaining({ ncm: null, origin: null }));
    expect(call("/fiscal/unknown", 1).status).toBe(404);
    expect(call("/fiscal/readiness", 1, "POST").status).toBe(404);
  });
});
