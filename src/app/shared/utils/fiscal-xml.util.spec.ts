import { parseFiscalXml } from "./fiscal-xml.util";

describe("parseFiscalXml", () => {
  const nfe = `<NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe12345678" versao="4.00">
    <ide><serie>1</serie><nNF>2</nNF><dhEmi>2026-01-01T12:00:00-03:00</dhEmi></ide>
    <emit><CNPJ>11222333000181</CNPJ><xNome>Oficina antiga</xNome><enderEmit><xLgr>Rua A</xLgr><nro>10</nro></enderEmit><IE>123</IE></emit>
    <dest><CPF>12345678909</CPF><xNome>Cliente arquivado</xNome><enderDest><xLgr>Rua B</xLgr><nro>20</nro></enderDest></dest>
    <det nItem="1"><prod><xProd>Filtro</xProd><qCom>2</qCom><vUnCom>10.00</vUnCom><vProd>20.00</vProd><vDesc>5.00</vDesc></prod></det>
    <total><ICMSTot><vProd>20.00</vProd><vDesc>5.00</vDesc><vNF>15.00</vNF></ICMSTot></total>
    <pag><detPag><tPag>17</tPag><vPag>15.00</vPag></detPag></pag>
  </infNFe></NFe>`;

  it("reads the archived NF-e fields and payments", () => {
    const result = parseFiscalXml(nfe);
    expect(result.type).toBe("NFE");
    expect(result.key).toBe("12345678");
    expect(result.issuer.name).toBe("Oficina antiga");
    expect(result.recipient.address).toBe("Rua B, 20");
    expect(result.items).toEqual([{ description: "Filtro", quantity: 2, unitPrice: 10, total: 20, discount: 5 }]);
    expect(result.total).toBe(15);
    expect(result.discount).toBe(5);
    expect(result.payments).toEqual([{ method: "Pix", amount: 15 }]);
    expect(result.protocol).toBe("");
  });

  it("reads a protocol when present", () => {
    expect(parseFiscalXml(`<nfeProc>${nfe}<protNFe><infProt><nProt>999</nProt></infProt></protNFe></nfeProc>`).protocol).toBe("999");
  });

  it("reads the simulated NFS-e structure", () => {
    const result = parseFiscalXml(`<NFSeSimulada versao="1.0" ambiente="SIMULACAO">
      <prestador><CNPJ>11222333000181</CNPJ><razaoSocial>Oficina</razaoSocial><IM>42</IM><endereco><logradouro>Rua A</logradouro><numero>10</numero></endereco></prestador>
      <tomador><documento>12345678909</documento><nome>Maria</nome><endereco><logradouro>Rua C</logradouro><numero>33</numero></endereco></tomador>
      <servicos><servico><descricao>Troca</descricao><quantidade>1</quantidade><valorUnitario>50</valorUnitario><valor>50</valor><desconto>10</desconto></servico></servicos>
      <itemListaServico>14.01</itemListaServico><aliquotaIss>5</aliquotaIss><baseCalculo>40</baseCalculo><valorIss>2</valorIss><valorLiquido>40</valorLiquido><descontos>10</descontos><numero>3</numero><serie>1</serie><codigoVerificacao>999</codigoVerificacao><dataEmissao>2026-01-01</dataEmissao>
    </NFSeSimulada>`);
    expect(result.type).toBe("NFSE");
    expect(result.issuer.registration).toBe("42");
    expect(result.recipient.name).toBe("Maria");
    expect(result.recipient.address).toBe("Rua C, 33");
    expect(result.items[0].description).toBe("Troca");
    expect(result.total).toBe(40);
    expect(result.iss).toBe(2);
    expect(result.issRate).toBe(5);
    expect(result.serviceCode).toBe("14.01");
    expect(result.protocol).toBe("999");
  });

  it("rejects broken XML, unknown documents and missing totals", () => {
    for (const xml of ["<NFe>", "<unknown/>", nfe.replace("<vNF>15.00</vNF>", "")]) {
      expect(() => parseFiscalXml(xml)).toThrow();
    }
  });

  it("accepts the existing demo XML structure", () => {
    const demo = nfe.replace(/NFe/g, "NFSe").replace("<ICMSTot>", "").replace("</ICMSTot>", "");
    expect(parseFiscalXml(demo).type).toBe("NFSE");
  });
});
