import { fiscalControl, fiscalDigits, FiscalField, fiscalValid } from "./fiscal.util";

describe("fiscal formats", () => {
  const cases: [FiscalField, unknown, unknown][] = [
    ["legalName", "Oficina", "x".repeat(121)],
    ["municipalRegistration", "ABC123", "ABC-123"],
    ["street", "Rua", "x".repeat(81)],
    ["number", "10", "x".repeat(11)],
    ["complement", "Apto", "x".repeat(61)],
    ["district", "Centro", "x".repeat(61)],
    ["zipCode", "12345678", "1234"],
    ["stateRegistration", "ISENTO", "A123"],
    ["stateRegistration", "12", "1"],
    ["ncm", "12345678", "1234567"],
    ["cest", "1234567", "123456"],
    ["cfop", "1234", "9234"],
    ["defaultCfop", "1234", "123"],
    ["cnae", "1234567", "12345678"],
    ["serviceCode", "01.01", "1.1"],
    ["cityCode", "4314902", "431490"],
    ["icmsCode", "000", "0"],
    ["pisCst", "01", "001"],
    ["cofinsCst", "01", "a1"],
    ["commercialUnit", "UN", "ABCDEFG"],
    ["issRate", 0, -1],
    ["issRate", 5, 5.0001],
    ["issRate", 4.1234, 4.12345],
    ["origin", 0, 9],
    ["taxRegime", "REGIME_NORMAL", "OUTRO"],
    ["icmsTaxpayerIndicator", "ISENTO", "OUTRO"],
  ];

  for (const [field, valid, invalid] of cases) {
    it(`validates ${field}: ${valid}`, () => {
      expect(fiscalValid(field, valid)).toBeTrue();
      expect(fiscalValid(field, invalid)).toBeFalse();
      expect(fiscalValid(field, null)).toBeTrue();
      expect(fiscalValid(field, "")).toBeTrue();
    });
  }

  it("normalizes masked digits and validates optional controls", () => {
    expect(fiscalDigits("1234.56.78")).toBe("12345678");
    expect(fiscalDigits("12345-678")).toBe("12345678");
    expect(fiscalDigits("1234-5/67")).toBe("1234567");
    expect(fiscalDigits(null)).toBe("");
    const control = fiscalControl("ncm");
    expect(control.valid).toBeTrue();
    control.setValue("123");
    expect(control.hasError("fiscalFormat")).toBeTrue();
    control.setValue("12345678");
    expect(control.valid).toBeTrue();
    expect(fiscalControl().valid).toBeTrue();
  });
});
