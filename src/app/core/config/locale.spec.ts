import { formatCurrency, formatDate, formatNumber } from "@angular/common";
import { LOCALE_ID } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { PrimeNGConfig } from "primeng/api";
import {
  APP_LOCALE,
  PT_BR_TRANSLATION,
  providePtBrLocale,
} from "./locale";

describe("pt-BR locale", () => {
  it("formats currency in reais with Brazilian separators", () => {
    expect(formatCurrency(1250, APP_LOCALE, "R$", "BRL")).toBe("R$\u00a01.250,00");
  });

  it("formats numbers with dot grouping and comma decimals", () => {
    expect(formatNumber(15000, APP_LOCALE, "1.0-0")).toBe("15.000");
    expect(formatNumber(1234.5, APP_LOCALE, "1.2-2")).toBe("1.234,50");
  });

  it("formats dates day first", () => {
    expect(formatDate("2026-12-20T10:30:00", "shortDate", APP_LOCALE)).toBe("20/12/2026");
    expect(formatDate("2026-12-20T10:30:00", "dd/MM/yyyy HH:mm", APP_LOCALE)).toBe(
      "20/12/2026 10:30",
    );
  });

  describe("providers", () => {
    beforeEach(() => {
      TestBed.configureTestingModule({ providers: [providePtBrLocale()] });
    });

    it("provides pt-BR as the application locale", () => {
      expect(TestBed.inject(LOCALE_ID)).toBe("pt-BR");
    });

    it("translates the PrimeNG components to Portuguese on startup", () => {
      const config = TestBed.inject(PrimeNGConfig);
      expect(config.getTranslation("today")).toBe("Hoje");
      expect(config.getTranslation("clear")).toBe("Limpar");
      expect(config.getTranslation("monthNames")).toEqual(PT_BR_TRANSLATION.monthNames!);
      expect(config.getTranslation("dateFormat")).toBe("dd/mm/yy");
    });
  });
});
