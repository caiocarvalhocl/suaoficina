import { buildCsv, csvMoney, csvDate } from "./csv-export.util";
import { registerLocaleData } from "@angular/common";
import localePt from "@angular/common/locales/pt";

describe("CSV export", () => {
  it("uses BOM, semicolon, CRLF and quotes", () => {
    expect(buildCsv([{ name: 'a;"b"', amount: 12.5 }], [
      { header: "Nome", value: row => row.name },
      { header: "Valor", value: row => row.amount },
    ])).toBe('\uFEFF"Nome";"Valor"\r\n"a;""b""";"12,5"');
  });

  it("protects formula cells", () => {
    for (const value of ["=1", "+1", "-1", "@a", "\t1", "\r1", -1]) {
      expect(buildCsv([value], [{ header: "X", value: row => row }])).toContain('"\'' + value + '"');
    }
  });

  it("formats null, boolean, numbers and dates", () => {
    registerLocaleData(localePt);
    expect(csvDate("2026-01-02T03:04:00")).toBe("02/01/2026 03:04");
    expect(csvDate(null)).toBe("");
    expect(csvMoney(1234.56)).toBe("1234,56");
    expect(csvMoney(null)).toBe("");
    expect(buildCsv([true, false, null], [{ header: "X", value: row => row }])).toBe('\uFEFF"X"\r\n"Sim"\r\n"Não"\r\n""');
  });
});
