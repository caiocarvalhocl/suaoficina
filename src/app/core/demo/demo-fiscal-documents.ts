import { WorkshopSettings } from "../config/workshop";
import { FiscalDocument, FiscalDocumentRow, FiscalDocumentType, FISCAL_SORT_FIELDS, FISCAL_TYPES, FISCAL_STATUSES } from "../services/fiscal-document.service";
import { ServiceOrder, ServiceOrderItem } from "../services/service-order.service";
import { documentCheckDigit, documentDigits, isValidCnpj } from "../../shared/utils/document.util";
import { escapeHtml } from "../../shared/utils/escape-html.util";
import { DemoDatabase } from "./demo-data";
import { DemoHttpError } from "./demo-http-error";
import { DemoRequest, DemoResponse } from "./demo-backend";
import { isWithinPeriod, parseOptionalId, parsePeriod, parseSort, sortRows } from "./demo-list-query";
import type { Sale } from "../services/sale.service";
import { assertSaleFiscalReady, completeSaleXml } from "./demo-sale-fiscal";

interface StoredDocument {
  document: FiscalDocument;
  orderId: number | null;
  saleId?: number;
  clientName: string;
  xml: string;
  cancelledAt?: string;
  cancelReason?: string;
}

export function fiscalAccessKey(workshop: WorkshopSettings, date: string, number: number): string {
  const uf = workshop.cityCode?.slice(0, 2) ?? "35";
  const base = uf + date.slice(2, 7).replace("-", "") + documentDigits(workshop.document ?? "").padStart(14, "0") + "55001" + String(number).padStart(9, "0") + "1" + String(number).padStart(8, "0");
  return base + documentCheckDigit(base, Array.from({ length: 43 }, (_, index) => 2 + (42 - index) % 8));
}

function fiscalXml(doc: FiscalDocument, workshop: WorkshopSettings, client: string, items: ServiceOrderItem[]): string {
  const root = doc.type === "NFE" ? "NFe" : "NFSe";
  const details = items.map((item, index) => `<det nItem="${index + 1}"><prod><xProd>${escapeHtml(item.description)}</xProd><qCom>${item.quantity}</qCom><vUnCom>${item.unitPrice.toFixed(2)}</vUnCom><vProd>${(item.totalPrice ?? item.quantity * item.unitPrice).toFixed(2)}</vProd></prod></det>`).join("");
  return `<${root}><inf${root} Id="${root}${doc.accessKey ?? doc.number}"><ide><serie>${doc.series}</serie><nNF>${doc.number}</nNF><dhEmi>${doc.issuedAt}</dhEmi><tpAmb>2</tpAmb></ide><emit><CNPJ>${escapeHtml(documentDigits(workshop.document ?? ""))}</CNPJ><xNome>${escapeHtml(workshop.legalName ?? "")}</xNome><IE>${escapeHtml(workshop.stateRegistration ?? "")}</IE></emit><dest><xNome>${escapeHtml(client)}</xNome></dest>${details}<total><vNF>${doc.total.toFixed(2)}</vNF></total><infAdic><infCpl>Simulação do modo demonstração</infCpl></infAdic></inf${root}></${root}>`;
}

export class DemoFiscalDocuments {
  private rows: StoredDocument[] = [];

  reset(): void { this.rows = []; }

  snapshot(): StoredDocument[] { return this.rows; }

  restore(rows: StoredDocument[]): void { this.rows = rows; }

  hasAuthorizedSale(id: number): boolean {
    return this.rows.some(row => row.saleId === id && row.document.status === "AUTHORIZED_SIMULATED");
  }

  saleSummaries(id: number) {
    return this.rows.filter(row => row.saleId === id).reverse().map(({ document: { id, type, number, series, status, issuedAt } }) => ({ id, type, number, series, status, issuedAt }));
  }

  bySale(method: string, id: number, sales: Sale[], db: DemoDatabase, workshop: WorkshopSettings): DemoResponse {
    const sale = sales.find(row => row.id === id);
    if (!sale) throw DemoHttpError.notFound(`Venda não encontrada com id: ${id}`);
    if (method !== "POST") throw DemoHttpError.notFound("Recurso não encontrado");
    if (sale.status !== "COMPLETED") throw DemoHttpError.badRequest("Só é possível emitir nota de vendas concluídas");
    const client = db.clients.find(row => row.id === sale.clientId);
    if (!client) throw DemoHttpError.badRequest("Informe um cliente com CPF ou CNPJ na venda para emitir a nota");
    if (this.hasAuthorizedSale(id)) throw new DemoHttpError(409, "Já existe uma nota autorizada para esta venda. Cancele-a antes de emitir outra");
    assertSaleFiscalReady(sale, client, db, workshop);
    const documentId = this.rows.length + 1;
    const number = this.rows.filter(row => row.document.type === "NFE").length + 1;
    const issuedAt = new Date().toISOString();
    const document: FiscalDocument = { id: documentId, type: "NFE", status: "AUTHORIZED_SIMULATED", environment: "SIMULACAO", series: 1, number,
      accessKey: fiscalAccessKey(workshop, issuedAt, number), protocol: "999" + String(documentId).padStart(12, "0"), issuedAt, total: sale.totalAmount };
    const items: ServiceOrderItem[] = sale.items.map(item => ({ ...item, type: "PART", totalPrice: item.lineTotal }));
    const xml = completeSaleXml(fiscalXml(document, workshop, client.name, items), sale, client);
    this.rows.push({ document, orderId: null, saleId: id, clientName: client.name, xml });
    return { status: 201, body: { ...document, orderId: null, orderNumber: null, saleId: id, clientName: client.name } };
  }

  byOrder(method: string, orderId: number, req: DemoRequest, db: DemoDatabase, workshop: WorkshopSettings): DemoResponse {
    const order = db.orders.find(row => row.id === orderId);
    if (!order) throw DemoHttpError.notFound("Ordem de serviço não encontrada");
    if (method === "GET") return { status: 200, body: this.rows.filter(row => row.orderId === orderId).map(row => ({ ...row.document })) };
    if (method !== "POST") throw DemoHttpError.notFound("Recurso não encontrado");
    const type = (req.body as { type?: FiscalDocumentType } | null)?.type;
    if (!type || !FISCAL_TYPES.includes(type)) throw DemoHttpError.badRequest("Tipo de nota inválido");
    return { status: 201, body: this.emit(order, type, db, workshop) };
  }

  private emit(order: ServiceOrder, type: FiscalDocumentType, db: DemoDatabase, workshop: WorkshopSettings): FiscalDocument {
    if (order.status !== "COMPLETED") throw DemoHttpError.badRequest("Só é possível emitir nota de ordens concluídas");
    const items = (order.items ?? []).filter(item => item.type === (type === "NFE" ? "PART" : "SERVICE"));
    if (!items.length) throw DemoHttpError.badRequest("A OS não possui itens deste tipo");
    if (this.rows.some(row => row.orderId === order.id && row.document.type === type && row.document.status === "AUTHORIZED_SIMULATED")) {
      throw new DemoHttpError(409, "Já existe uma nota autorizada para esta OS. Cancele-a antes de emitir outra");
    }
    const missing: string[] = [];
    if (!workshop.document || !isValidCnpj(workshop.document)) missing.push("Oficina: CNPJ");
    if (!workshop.legalName?.trim()) missing.push("Oficina: razão social");
    if (!workshop.cityCode) missing.push("Oficina: código IBGE");
    if (type === "NFE" && !workshop.stateRegistration?.trim()) missing.push("Oficina: inscrição estadual");
    if (type === "NFSE" && !workshop.serviceCode?.trim()) missing.push("Oficina: código de serviço");
    if (type === "NFE") {
      for (const item of items) {
        const product = db.products.find(row => row.id === item.productId);
        if (!product) throw DemoHttpError.badRequest(`A OS tem peça sem produto cadastrado: ${item.description}`);
        if (!product.ncm) missing.push(`Produto ${product.name}: NCM`);
      }
    }
    if (missing.length) throw DemoHttpError.badRequest("Dados fiscais incompletos: " + [...new Set(missing)].join("; "));
    const id = this.rows.length + 1;
    const number = this.rows.filter(row => row.document.type === type).length + 1;
    const issuedAt = new Date().toISOString();
    const document: FiscalDocument = {
      id, type, status: "AUTHORIZED_SIMULATED", environment: "SIMULACAO", series: 1, number,
      accessKey: type === "NFE" ? fiscalAccessKey(workshop, issuedAt, number) : null,
      protocol: "999" + String(id).padStart(12, "0"), issuedAt,
      total: Math.round(items.reduce((sum, item) => sum + (item.totalPrice ?? item.quantity * item.unitPrice), 0) * 100) / 100,
    };
    const clientName = db.clients.find(row => row.id === order.clientId)?.name ?? order.clientName ?? "";
    this.rows.push({ document, orderId: order.id!, clientName, xml: fiscalXml(document, workshop, clientName, items) });
    return { ...document };
  }

  list(params: DemoRequest["params"]): FiscalDocumentRow[] {
    const type = params["type"];
    const status = params["status"];
    if (type && !FISCAL_TYPES.some(value => value === type) || status && !FISCAL_STATUSES.some(value => value === status)) throw DemoHttpError.badRequest("Filtro inválido");
    const period = parsePeriod(params["from"], params["to"], "emissão");
    const orderId = parseOptionalId(params["orderId"]);
    const saleId = parseOptionalId(params["saleId"]);
    const sort = parseSort(params["sort"], FISCAL_SORT_FIELDS, { field: "issuedAt", descending: true });
    const rows = this.rows.filter(row => (!type || row.document.type === type) && (!status || row.document.status === status) && isWithinPeriod(period, row.document.issuedAt))
      .filter(row => (orderId === null || row.orderId === orderId) && (saleId === null || row.saleId === saleId))
      .map(({ document: { id, type, status, series, number, accessKey, issuedAt, total }, orderId, saleId, clientName }) => ({ id, type, status, series, number, accessKey, issuedAt, total, orderId, saleId: saleId ?? null, orderNumber: orderId, clientName }));
    return sortRows(rows, sort, { id: row => row.id, issuedAt: row => row.issuedAt, number: row => row.number, total: row => row.total, status: row => row.status });
  }

  document(method: string, rest: string[], req: DemoRequest): DemoResponse {
    const row = this.rows.find(entry => entry.document.id === Number(rest[0]));
    if (!row) throw DemoHttpError.notFound("Nota fiscal não encontrada");
    if (method === "GET" && rest.length === 1) return { status: 200, body: { ...row.document, orderId: row.orderId, orderNumber: row.orderId, saleId: row.saleId ?? null, clientName: row.clientName, cancelledAt: row.cancelledAt ?? null, cancelReason: row.cancelReason ?? null } };
    if (method === "GET" && rest[1] === "xml") {
      const wrap = req.params["wrap"] ?? "none";
      if (wrap !== "none" && (wrap !== "batch" || row.document.type !== "NFE")) throw DemoHttpError.badRequest(row.saleId ? "Formato XML não suportado para este documento" : "Formato de XML inválido");
      const xml = wrap === "batch" ? `<enviNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><idLote>${row.document.id}</idLote><indSinc>1</indSinc>${row.xml}</enviNFe>` : row.xml;
      return { status: 200, body: xml, headers: { "Content-Type": "application/xml" } };
    }
    if (method === "POST" && rest[1] === "cancel") {
      const reason = (req.body as { reason?: unknown } | null)?.reason;
      if (typeof reason !== "string" || reason.trim().length < 15 || reason.trim().length > 255) throw DemoHttpError.badRequest(row.saleId ? "Motivo deve ter entre 15 e 255 caracteres" : "Justificativa deve ter entre 15 e 255 caracteres");
      if (row.document.status === "CANCELLED_SIMULATED") throw new DemoHttpError(409, "Nota já cancelada");
      row.document = { ...row.document, status: "CANCELLED_SIMULATED" };
      row.cancelledAt = new Date().toISOString();
      row.cancelReason = reason.trim();
      return { status: 200, body: { ...row.document, cancelledAt: row.cancelledAt, cancelReason: row.cancelReason, saleId: row.saleId ?? null, orderId: row.orderId, orderNumber: row.orderId } };
    }
    throw DemoHttpError.notFound("Recurso não encontrado");
  }
}

