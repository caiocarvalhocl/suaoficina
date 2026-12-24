import { documentDigits, formatDocument, isValidCpf, isValidCnpj, isValidDocument } from "./document.util";

function referenceCnpj(base: string): string {
  const digit = (value: string): string => {
    const sum = Array.from(value).reverse().reduce((total, character, index) => {
      const code = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ".indexOf(character);
      return total + (code < 10 ? code : code + 7) * (2 + index % 8);
    }, 0);
    return String((11 - sum % 11) % 11 % 10);
  };
  const partial = base + digit(base);
  return partial + digit(partial);
}

describe("document utilities", () => {
  it("formats partial and complete alphanumeric documents", () => {
    expect(formatDocument("a")).toBe("A");
    expect(formatDocument("123abc")).toBe("12.3AB.C");
    expect(formatDocument("12abc34501de")).toBe("12.ABC.345/01DE");
    expect(formatDocument("12abc34501deXX")).toBe("12.ABC.345/01DE-XX");
    expect(documentDigits(" 12.abc.345/01de-00 ")).toBe("12ABC34501DE00");
  });

  it("validates alphanumeric CNPJ using independently calculated check digits", () => {
    for (const base of ["12ABC34501DE", "ABCDEFGHIJKL", "Z00000000001", "112223330001"]) {
      const valid = referenceCnpj(base);
      expect(isValidCnpj(valid)).toBeTrue();
      expect(isValidDocument(formatDocument(valid.toLowerCase()))).toBeTrue();
      expect(isValidDocument(valid.slice(0, -1) + (Number(valid[13]) + 1) % 10)).toBeFalse();
      expect(isValidCnpj(valid.slice(0, -1) + "A")).toBeFalse();
      expect(isValidCnpj(valid.slice(0, -2) + "A" + valid[13])).toBeFalse();
    }
    expect(isValidDocument("A2998224725")).toBeFalse();
    expect(isValidDocument(referenceCnpj("AAAAAAAAAAAA"))).toBeFalse();
    expect(isValidDocument(referenceCnpj("111111111111"))).toBeFalse();
    expect(isValidDocument("12\u00dfBC34501DE00")).toBeFalse();
  });

  it("formats and normalizes CPF and CNPJ", () => {
    expect(formatDocument("52998224725")).toBe("529.982.247-25");
    expect(formatDocument("11222333000181")).toBe("11.222.333/0001-81");
    expect(documentDigits(" 11.222.333/0001-81 ")).toBe("11222333000181");
    expect(formatDocument("")).toBe("");
    expect(formatDocument("1234")).toBe("123.4");
  });

  it("validates CPF and CNPJ check digits", () => {
    expect(isValidDocument("529.982.247-25")).toBeTrue();
    expect(isValidDocument("11.222.333/0001-81")).toBeTrue();
    expect(isValidDocument("123")).toBeFalse();
    expect(isValidDocument("AB.222.333/0001-81")).toBeFalse();
    expect(isValidDocument("")).toBeFalse();
    expect(isValidCpf("52998224725")).toBeTrue();
    expect(isValidCnpj("11222333000181")).toBeTrue();
    expect(isValidCpf("529.982.247-25")).toBeTrue();
    expect(isValidCnpj("11.222.333/0001-81")).toBeTrue();
    for (const value of ["52998224724", "52998224735", "5299822472", "11111111111", "529982247250"]) {
      expect(isValidCpf(value)).toBeFalse();
      expect(isValidDocument(value)).toBeFalse();
    }
    for (const value of ["11222333000182", "11222333000191", "1122233300018", "00000000000000", "112223330001810"]) {
      expect(isValidCnpj(value)).toBeFalse();
      expect(isValidDocument(value)).toBeFalse();
    }
  });
});
