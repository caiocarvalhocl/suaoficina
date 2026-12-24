import type { Sale } from "../services/sale.service";
import type { Client } from "../services/client.service";
import type { WorkshopSettings } from "../config/workshop";
import type { DemoDatabase } from "./demo-data";
import { missingClient, missingProduct, missingWorkshop } from "./demo-fiscal";
import { DemoHttpError } from "./demo-http-error";
import { documentDigits } from "../../shared/utils/document.util";
import { escapeHtml } from "../../shared/utils/escape-html.util";

export function assertSaleFiscalReady(sale: Sale, client: Client, db: DemoDatabase, workshop: WorkshopSettings): void {
  const missing: string[] = [];
  const add = (name: string, fields: string[]) => { if (fields.length) missing.push(`${name}: ${fields.join(", ")}`); };
  add("Oficina", missingWorkshop(workshop, false));
  add("Cliente", missingClient(client));
  for (const item of sale.items) {
    const product = db.products.find(row => row.id === item.productId);
    if (product) add(`Produto ${product.name}`, missingProduct(product, workshop.defaultCfop));
  }
  if (missing.length) throw DemoHttpError.badRequest(`Dados fiscais incompletos: ${[...new Set(missing)].join("; ")}`);
  if (sale.totalAmount >= 10000000000) throw DemoHttpError.badRequest("Valor da venda excede o limite permitido para emissão fiscal");
}

export function completeSaleXml(xml: string, sale: Sale, client: Client): string {
  let remainingDiscount = Math.round(sale.discountAmount * 100);
  let index = 0;
  const payments = sale.payments.filter(payment => !payment.reversed).map(payment => `<detPag><tPag>${({ CASH: "01", PIX: "17", CREDIT_CARD: "03", DEBIT_CARD: "04" })[payment.method]}</tPag><vPag>${payment.amount.toFixed(2)}</vPag></detPag>`).join("");
  const clientDocument = documentDigits(client.documentNumber ?? "");
  const tag = clientDocument.length === 11 ? "CPF" : "CNPJ";
  return xml.replace("<dest>", `<dest><${tag}>${escapeHtml(clientDocument)}</${tag}>`)
    .replace(/<\/prod>/g, () => {
      const item = sale.items[index++];
      const discount = index === sale.items.length ? remainingDiscount : Math.min(remainingDiscount, Math.round(sale.discountAmount * 100 * item.lineTotal / sale.subtotalAmount));
      remainingDiscount -= discount;
      return `<vDesc>${(discount / 100).toFixed(2)}</vDesc></prod>`;
    })
    .replace("<total>", `<total><vProd>${sale.subtotalAmount.toFixed(2)}</vProd><vDesc>${sale.discountAmount.toFixed(2)}</vDesc>`)
    .replace("</infNFe>", `<pag>${payments}</pag></infNFe>`);
}
