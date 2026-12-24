export interface FiscalXmlItem {
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
  discount: number;
}

export interface FiscalParty {
  name: string;
  document: string;
  registration: string;
  address: string;
}

export interface FiscalXmlPreview {
  type: "NFE" | "NFSE";
  issuer: FiscalParty;
  recipient: FiscalParty;
  number: string;
  series: string;
  issuedAt: string;
  key: string;
  protocol: string;
  items: FiscalXmlItem[];
  total: number;
  discount: number;
  gross: number;
  payments: { method: string; amount: number }[];
  serviceCode: string;
  issRate: number;
  issBase: number;
  iss: number;
}

function child(parent: Element, name: string): Element | undefined {
  return Array.from(parent.children).find(element => element.localName === name);
}

function required(parent: Element, name: string): Element {
  const element = child(parent, name);
  if (!element) throw new Error("XML fiscal inválido");
  return element;
}

function value(parent: Element, name: string): string {
  return child(parent, name)?.textContent?.trim() ?? "";
}

function amount(parent: Element, name: string, optional = false): number {
  const text = value(parent, name);
  const result = Number(text);
  if ((!text && !optional) || !Number.isFinite(result)) throw new Error("XML fiscal inválido");
  return result;
}

function party(element: Element, service: boolean, issuer: boolean): FiscalParty {
  const address = child(element, service ? "endereco" : issuer ? "enderEmit" : "enderDest");
  const fields = service
    ? ["logradouro", "numero", "complemento", "bairro", "cidade", "UF", "CEP"]
    : ["xLgr", "nro", "xCpl", "xBairro", "xMun", "UF", "CEP"];
  return {
    name: value(element, service ? issuer ? "razaoSocial" : "nome" : "xNome"),
    document: value(element, "CNPJ") || value(element, "CPF") || value(element, "documento"),
    registration: value(element, service ? "IM" : "IE"),
    address: address ? fields.map(field => value(address, field)).filter(Boolean).join(", ") : "",
  };
}

function item(element: Element, service: boolean): FiscalXmlItem {
  return {
    description: value(element, service ? "descricao" : "xProd"),
    quantity: amount(element, service ? "quantidade" : "qCom"),
    unitPrice: amount(element, service ? "valorUnitario" : "vUnCom"),
    total: amount(element, service ? "valor" : "vProd"),
    discount: amount(element, service ? "desconto" : "vDesc", true),
  };
}

function parseService(root: Element): FiscalXmlPreview {
  const items = Array.from(required(root, "servicos").children).filter(element => element.localName === "servico").map(element => item(element, true));
  return {
    type: "NFSE",
    issuer: party(required(root, "prestador"), true, true),
    recipient: party(required(root, "tomador"), true, false),
    number: value(root, "numero"),
    series: value(root, "serie"),
    issuedAt: value(root, "dataEmissao"),
    key: "",
    protocol: value(root, "codigoVerificacao"),
    items,
    total: amount(root, "valorLiquido"),
    discount: amount(root, "descontos"),
    gross: items.reduce((sum, row) => sum + row.total, 0),
    payments: [],
    serviceCode: value(root, "itemListaServico"),
    issRate: amount(root, "aliquotaIss"),
    issBase: amount(root, "baseCalculo"),
    iss: amount(root, "valorIss"),
  };
}

function parseInvoice(root: Element): FiscalXmlPreview {
  const invoice = root.localName === "nfeProc" ? required(root, "NFe") : root;
  const service = invoice.localName === "NFSe";
  const info = required(invoice, service ? "infNFSe" : "infNFe");
  const ide = required(info, "ide");
  const totals = required(info, "total");
  const total = child(totals, "ICMSTot") ?? totals;
  const items = Array.from(info.children).filter(element => element.localName === "det").map(element => item(required(element, "prod"), false));
  const protocol = child(root, "protNFe");
  const protocolInfo = protocol && child(protocol, "infProt");
  const payments = child(info, "pag");
  const methods: Record<string, string> = { "01": "Dinheiro", "17": "Pix", "90": "Sem pagamento" };
  return {
    type: service ? "NFSE" : "NFE",
    issuer: party(required(info, "emit"), false, true),
    recipient: party(required(info, "dest"), false, false),
    number: value(ide, "nNF"),
    series: value(ide, "serie"),
    issuedAt: value(ide, "dhEmi"),
    key: service ? "" : info.getAttribute("Id")?.replace(/^NFe/, "") ?? "",
    protocol: protocolInfo ? value(protocolInfo, "nProt") : "",
    items,
    total: amount(total, "vNF"),
    discount: amount(total, "vDesc", true),
    gross: child(total, "vProd") ? amount(total, "vProd") : items.reduce((sum, row) => sum + row.total, 0),
    payments: payments ? Array.from(payments.children).filter(element => element.localName === "detPag").map(element => ({
      method: value(element, "xPag") || methods[value(element, "tPag")] || value(element, "tPag"),
      amount: amount(element, "vPag"),
    })) : [],
    serviceCode: "",
    issRate: 0,
    issBase: 0,
    iss: 0,
  };
}

export function parseFiscalXml(xml: string): FiscalXmlPreview {
  const document = new DOMParser().parseFromString(xml, "application/xml");
  const root = document.documentElement;
  if (document.getElementsByTagNameNS("*", "parsererror").length || !root) throw new Error("XML fiscal inválido");
  if (!["NFSeSimulada", "NFe", "nfeProc", "NFSe"].includes(root.localName)) throw new Error("XML fiscal inválido");
  const preview = root.localName === "NFSeSimulada" ? parseService(root) : parseInvoice(root);
  if (!preview.number || !preview.series || !preview.items.length || !Number.isFinite(Date.parse(preview.issuedAt))) {
    throw new Error("XML fiscal inválido");
  }
  return preview;
}
