import { DemoBackend } from "./demo-backend";
import { DemoFiscalDocuments, fiscalAccessKey } from "./demo-fiscal-documents";
import { createDemoDatabase } from "./demo-data";
import { DEMO_WORKSHOP } from "./demo-workshop";
import { FiscalDocument } from "../services/fiscal-document.service";
import { ServiceOrder } from "../services/service-order.service";
import { Page } from "../../shared/types/Page";

describe("DemoFiscalDocuments", () => {
  const workshop = { ...DEMO_WORKSHOP, cityCode: "3550308", stateRegistration: "ISENTO", serviceCode: "14.01" };

  it("validates issuance, sequences, cancellation and XML wrapping", () => {
    const db = createDemoDatabase();
    const order = db.orders.find(row => row.status === "COMPLETED" && row.items?.some(item => item.type === "PART") && row.items?.some(item => item.type === "SERVICE"))!;
    expect(order).toBeDefined();
    const demo = new DemoFiscalDocuments();
    const request = { method: "POST", path: "", body: { type: "NFE" }, params: {} };
    expect(() => demo.byOrder("POST", order.id!, request, db, DEMO_WORKSHOP)).toThrowError(/Dados fiscais incompletos/);
    db.products.forEach(product => product.ncm = "12345678");
    const result = demo.byOrder("POST", order.id!, request, db, workshop);
    const doc = result.body as FiscalDocument;
    expect(result.status).toBe(201);
    expect(doc.accessKey).toMatch(/^\d{44}$/);
    expect(doc.protocol).toMatch(/^999/);
    expect(() => demo.byOrder("POST", order.id!, request, db, workshop)).toThrowError(/Já existe/);
    expect(demo.list({ type: "NFE" }).length).toBe(1);
    expect(demo.list({ type: "NFSE" })).toEqual([]);
    const xml = demo.document("GET", [String(doc.id), "xml"], { ...request, params: { wrap: "batch" } });
    expect(xml.body).toContain("<enviNFe");
    expect(xml.body).toContain("Simulação do modo demonstração");
    expect(() => demo.document("POST", [String(doc.id), "cancel"], { ...request, body: { reason: "curta" } })).toThrowError(/Justificativa/);
    const cancel = { ...request, body: { reason: "Justificativa suficiente" } };
    expect(demo.document("POST", [String(doc.id), "cancel"], cancel).body).toEqual(jasmine.objectContaining({ status: "CANCELLED_SIMULATED" }));
    expect(() => demo.document("POST", [String(doc.id), "cancel"], cancel)).toThrowError("Nota já cancelada");
    expect((demo.byOrder("POST", order.id!, request, db, workshop).body as FiscalDocument).number).toBe(2);
    const service = demo.byOrder("POST", order.id!, { ...request, body: { type: "NFSE" } }, db, workshop).body as FiscalDocument;
    expect(service.accessKey).toBeNull();
    expect(service.number).toBe(1);
    expect(() => demo.document("GET", [String(service.id), "xml"], { ...request, params: { wrap: "batch" } })).toThrowError("Formato de XML inválido");
    expect(demo.document("GET", [String(service.id), "xml"], request).body).toContain("<NFSe>");
    expect(demo.byOrder("GET", order.id!, request, db, workshop).body).toEqual(jasmine.arrayContaining([service]));
    expect(demo.list({ status: "CANCELLED_SIMULATED" }).length).toBe(1);
    expect(demo.list({ from: "1900-01-01", to: "1900-01-02" })).toEqual([]);
    expect(() => demo.list({ type: "INVALID" })).toThrowError("Filtro inválido");
    demo.reset();
    expect(demo.list({})).toEqual([]);
  });

  it("rejects incomplete orders, missing products and unsupported requests", () => {
    const db = createDemoDatabase();
    const order = db.orders.find(row => row.status === "COMPLETED")!;
    const demo = new DemoFiscalDocuments();
    const req = { method: "POST", path: "", params: {}, body: { type: "NFE" } };
    const original = order.items;
    order.status = "OPEN";
    expect(() => demo.byOrder("POST", order.id!, req, db, workshop)).toThrowError(/ordens concluídas/);
    order.status = "COMPLETED";
    order.items = [];
    expect(() => demo.byOrder("POST", order.id!, req, db, workshop)).toThrowError(/não possui itens/);
    order.items = [{ type: "PART", description: "Peça avulsa", quantity: 1, unitPrice: 5 }];
    expect(() => demo.byOrder("POST", order.id!, req, db, workshop)).toThrowError(/sem produto cadastrado/);
    order.items = original;
    expect(() => demo.byOrder("POST", order.id!, { ...req, body: {} }, db, workshop)).toThrowError("Tipo de nota inválido");
    expect(() => demo.byOrder("DELETE", order.id!, req, db, workshop)).toThrowError("Recurso não encontrado");
    expect(() => demo.byOrder("GET", -1, req, db, workshop)).toThrowError(/não encontrada/);
    expect(() => demo.document("GET", ["999", "xml"], req)).toThrowError(/não encontrada/);
  });

  it("generates the access key with modulus 11", () => {
    const key = fiscalAccessKey(workshop, "2026-12-01", 1);
    expect(key.length).toBe(44);
    const sum = [...key.slice(0, 43)].reverse().reduce((total, digit, index) => total + Number(digit) * (2 + index % 8), 0);
    expect(Number(key[43])).toBe(sum % 11 < 2 ? 0 : 11 - sum % 11);
  });

  it("restricts all endpoints to administrators", () => {
    const backend = new DemoBackend();
    for (const id of [2, 3]) {
      for (const [method, path] of [["GET", "/fiscal-documents"], ["GET", "/service-orders/1/fiscal-documents"], ["POST", "/service-orders/1/fiscal-documents"], ["GET", "/fiscal-documents/1/xml"], ["POST", "/fiscal-documents/1/cancel"]]) {
        expect(backend.handle({ method, path, body: {}, params: {}, authorization: "Bearer demo-token-" + id }).status).toBe(403);
      }
    }
  });

  it("serves the administrative fiscal flow through the backend routes", () => {
    const backend = new DemoBackend();
    const call = (method: string, path: string, body?: unknown, params: Record<string, string> = {}) =>
      backend.handle({ method, path, body, params, authorization: "Bearer demo-token-1" });
    const orders = call("GET", "/service-orders", undefined, { status: "COMPLETED", size: "100" }).body as Page<ServiceOrder>;
    const order = orders.content.find(row => row.items?.some(item => item.type === "SERVICE"))!;
    const path = `/service-orders/${order.id}/fiscal-documents`;
    expect(call("POST", path, { type: "NFSE" }).status).toBe(400);
    expect(call("PUT", "/workshop", workshop).status).toBe(200);
    const issued = call("POST", path, { type: "NFSE" });
    expect(issued.status).toBe(201);
    const doc = issued.body as FiscalDocument;
    expect(call("GET", path).body).toEqual([doc]);
    expect(call("POST", path, { type: "NFSE" }).status).toBe(409);
    expect(call("GET", "/fiscal-documents", undefined, { type: "NFSE" }).body).toEqual(jasmine.objectContaining({ totalElements: 1 }));
    expect(call("GET", `/fiscal-documents/${doc.id}/xml`).headers?.["Content-Type"]).toBe("application/xml");
    expect(call("POST", `/fiscal-documents/${doc.id}/cancel`, { reason: "Justificativa suficiente" }).status).toBe(200);
    expect(call("POST", `/fiscal-documents/${doc.id}/cancel`, { reason: "Justificativa suficiente" }).status).toBe(409);
  });
});

