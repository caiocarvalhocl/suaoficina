import { DemoBackend } from "./demo-backend";
import type { Sale } from "../services/sale.service";
import { DemoFiscalDocuments } from "./demo-fiscal-documents";
import { DemoSales } from "./demo-sales";
import { createDemoDatabase } from "./demo-data";
import { DEMO_WORKSHOP } from "./demo-workshop";
import { parseFiscalXml } from "../../shared/utils/fiscal-xml.util";

describe("demo sale fiscal documents", () => {
  it("restricts issuance and requires a registered client and fiscal readiness", () => {
    const backend = new DemoBackend();
    const call = (method: string, path: string, user = 1) => backend.handle({ method, path, params: {}, body: {}, authorization: `Bearer demo-token-${user}` });
    const sales = (call("GET", "/sales").body as { content: Sale[] }).content;
    const anonymous = sales.find(sale => !sale.clientId)!;
    const registered = sales.find(sale => sale.clientId)!;
    const path = `/sales/${anonymous.id}/fiscal-documents`;
    expect(call("POST", path, 2).status).toBe(403);
    expect(call("POST", path).body).toEqual({ message: "Informe um cliente com CPF ou CNPJ na venda para emitir a nota" });
    expect(call("POST", `/sales/${registered.id}/fiscal-documents`).status).toBe(400);
    expect(call("GET", `/sales/${registered.id}`, 1).body).toEqual(jasmine.objectContaining({ fiscalDocuments: [] }));
    expect(call("GET", `/sales/${registered.id}`, 2).body).toEqual(jasmine.objectContaining({ fiscalDocuments: null }));
  });

  it("issues, previews, cancels and reissues a sale invoice using the shared sequence", () => {
    const db = createDemoDatabase();
    const sales = new DemoSales();
    sales.reset(db);
    const sale = sales.rows.find(row => row.clientId)!;
    const client = db.clients.find(row => row.id === sale.clientId)!;
    Object.assign(client, { city: "São Paulo", state: "SP", cityCode: "3550308", street: "Rua A", number: "1", district: "Centro", zipCode: "01001000", icmsTaxpayerIndicator: "NAO_CONTRIBUINTE" });
    db.products.forEach(product => Object.assign(product, { ncm: "27101932", origin: 0, cfop: "5102", icmsCode: "102", pisCst: "49", cofinsCst: "49", commercialUnit: "UN" }));
    const workshop = { ...DEMO_WORKSHOP, stateRegistration: "ISENTO" };
    const fiscal = new DemoFiscalDocuments();
    const response = fiscal.bySale("POST", sale.id, sales.rows, db, workshop);
    expect(response.status).toBe(201);
    expect(fiscal.hasAuthorizedSale(sale.id)).toBeTrue();
    expect(() => fiscal.bySale("POST", sale.id, sales.rows, db, workshop)).toThrowError("Já existe uma nota autorizada para esta venda. Cancele-a antes de emitir outra");
    const document = fiscal.list({ saleId: String(sale.id) })[0];
    expect(document.orderId).toBeNull();
    const xml = fiscal.document("GET", [String(document.id), "xml"], { method: "GET", path: "", body: null, params: {} }).body as string;
    const preview = parseFiscalXml(xml);
    expect(preview.total).toBe(sale.totalAmount);
    expect(preview.payments[0].amount).toBe(sale.payments[0].amount);
    fiscal.document("POST", [String(document.id), "cancel"], { method: "POST", path: "", body: { reason: "Cancelamento para teste" }, params: {} });
    expect(fiscal.hasAuthorizedSale(sale.id)).toBeFalse();
    expect(fiscal.bySale("POST", sale.id, sales.rows, db, workshop).status).toBe(201);
    expect(fiscal.saleSummaries(sale.id).map(row => row.number)).toEqual([2, 1]);
  });
});
