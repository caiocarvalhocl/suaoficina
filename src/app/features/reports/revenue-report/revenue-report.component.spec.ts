import { ExportService } from "@core/services/export.service";
import { PrintService } from "@core/services/print.service";
import { WorkshopService } from "@core/services/workshop.service";
import { EMPTY_WORKSHOP } from "@core/config/workshop";
import { TestBed } from "@angular/core/testing";
import { HttpErrorResponse } from "@angular/common/http";
import { Router, provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { Subject, of, throwError } from "rxjs";
import {
  FORBIDDEN_MESSAGE,
  LOAD_ERROR_MESSAGE,
  RevenueReportComponent,
} from "./revenue-report.component";
import { ReportService, RevenueReport } from "@core/services/report.service";
import {
  currentMonthPeriod,
  periodForPreset,
  previousPeriod,
} from "@shared/utils/revenue-period.util";

describe("RevenueReportComponent", () => {
  let reportService: jasmine.SpyObj<ReportService>;
  let router: Router;
  let harness: RouterTestingHarness;

  const report: RevenueReport = {
    startDate: "2026-12-01",
    endDate: "2026-12-20",
    orderCount: 4,
    totalRevenue: 1000,
    averageTicket: 250,
    servicesAmount: 400,
    partsAmount: 700,
    discountAmount: 100,
    costAmount: 300,
    marginAmount: 700,
    itemsWithUnknownCost: 0,
    ordersWithUnknownCost: 0,
  };

  const emptyReport: RevenueReport = {
    ...report,
    orderCount: 0,
    totalRevenue: 0,
    averageTicket: 0,
    servicesAmount: 0,
    partsAmount: 0,
    discountAmount: 0,
    costAmount: 0,
    marginAmount: 0,
  };

  const text = (): string => harness.routeNativeElement?.textContent ?? "";
  const query = <T extends HTMLElement>(selector: string): T | null =>
    harness.routeNativeElement?.querySelector<T>(selector) ?? null;
  const queryAll = (selector: string): HTMLElement[] =>
    Array.from(
      harness.routeNativeElement?.querySelectorAll<HTMLElement>(selector) ?? [],
    );
  const metrics = (): string[] =>
    queryAll(".metric").map((el) => el.textContent ?? "");

  const open = async (url = "/reports/revenue") => {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, RevenueReportComponent);
    harness.detectChanges();
  };

  const type = (id: string, value: string): void => {
    const input = query<HTMLInputElement>(`#${id}`) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event("input"));
    input.dispatchEvent(new Event("blur"));
    harness.detectChanges();
  };

  const submit = async (): Promise<void> => {
    query<HTMLButtonElement>('button[type="submit"]')?.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
  };

  const pressPreset = async (label: string): Promise<void> => {
    queryAll("button")
      .find((button) => button.textContent?.trim() === label)
      ?.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
  };

  const lastRequestedPeriod = () =>
    reportService.revenue.calls.argsFor(reportService.revenue.calls.count() - 2)[0];

  beforeEach(() => {
    jasmine.clock().mockDate(new Date("2026-12-22T01:30:00Z"));
    reportService = jasmine.createSpyObj("ReportService", ["revenue"]);
    reportService.revenue.and.returnValue(of(report));
    TestBed.configureTestingModule({
      providers: [
        { provide: WorkshopService, useValue: { get: () => of(EMPTY_WORKSHOP) } },
        provideRouter([
          { path: "reports/revenue", component: RevenueReportComponent },
        ]),
        { provide: ReportService, useValue: reportService },
      ],
    });
    router = TestBed.inject(Router);
  });

  afterEach(() => jasmine.clock().uninstall());

  it("shows counter sales and combined revenue when provided", async () => {
    reportService.revenue.and.returnValue(of({ ...report, salesCount: 2, salesRevenue: 150, combinedRevenue: 1150 }));
    await open();
    expect(text()).toContain("Vendas de balcão");
    expect(text()).toContain("Faturamento total (OS + balcão)");
    expect(text()).toContain("2 vendas");
    const exporter = spyOn(TestBed.inject(ExportService), "rows").and.callThrough();
    const component = harness.routeDebugElement?.componentInstance as RevenueReportComponent;
    component.exportCsv();
    expect(exporter.calls.mostRecent().args[2].map(column => column.header)).toContain("Faturamento total (OS + balcão)");
  });

  it("omits counter sales when the report does not contain them", async () => {
    await open();
    expect(text()).not.toContain("Vendas de balcão");
  });

  describe("default period and URL state", () => {
    it("falls back to the current month and writes it to the URL", async () => {
      await open();

      const month = currentMonthPeriod();
      expect(lastRequestedPeriod()).toEqual(month);
      expect(router.url).toBe(
        `/reports/revenue?startDate=${month.startDate}&endDate=${month.endDate}`,
      );
    });

    it("uses the period in the URL and fills the date fields", async () => {
      await open("/reports/revenue?startDate=2026-11-05&endDate=2026-11-20");

      expect(lastRequestedPeriod()).toEqual({
        startDate: "2026-11-05",
        endDate: "2026-11-20",
      });
      expect(query<HTMLInputElement>("#startDate")?.value).toBe("2026-11-05");
      expect(query<HTMLInputElement>("#endDate")?.value).toBe("2026-11-20");
      expect(reportService.revenue).toHaveBeenCalledTimes(2);
      expect(reportService.revenue.calls.argsFor(1)[0]).toEqual(
        previousPeriod(lastRequestedPeriod()),
      );
    });

    it("replaces a malformed URL period with the current month", async () => {
      await open("/reports/revenue?startDate=abc&endDate=2026-11-20");

      expect(lastRequestedPeriod()).toEqual(currentMonthPeriod());
      expect(router.url).toContain(
        `startDate=${currentMonthPeriod().startDate}`,
      );
    });

    it("keeps the period in the URL when the filter is applied", async () => {
      await open("/reports/revenue?startDate=2026-11-05&endDate=2026-11-20");

      type("startDate", "2026-10-01");
      type("endDate", "2026-10-31");
      await submit();

      expect(router.url).toBe(
        "/reports/revenue?startDate=2026-10-01&endDate=2026-10-31",
      );
      expect(lastRequestedPeriod()).toEqual({
        startDate: "2026-10-01",
        endDate: "2026-10-31",
      });
    });

    it("reloads when the same period is applied again", async () => {
      await open("/reports/revenue?startDate=2026-11-05&endDate=2026-11-20");

      await submit();

      expect(reportService.revenue).toHaveBeenCalledTimes(4);
    });

    it("reacts to the browser navigating to another period", async () => {
      await open("/reports/revenue?startDate=2026-11-05&endDate=2026-11-20");

      await router.navigateByUrl(
        "/reports/revenue?startDate=2026-01-01&endDate=2026-01-31",
      );
      harness.detectChanges();

      expect(lastRequestedPeriod()).toEqual({
        startDate: "2026-01-01",
        endDate: "2026-01-31",
      });
      expect(query<HTMLInputElement>("#startDate")?.value).toBe("2026-01-01");
    });
  });

  describe("shortcuts", () => {
    beforeEach(() =>
      open("/reports/revenue?startDate=2026-11-05&endDate=2026-11-20"),
    );

    ["Hoje", "Últimos 7 dias", "Este mês", "Mês passado"].forEach(
      (label, index) => {
        const ids = ["today", "last7Days", "thisMonth", "lastMonth"] as const;

        it(`"${label}" loads and shows its period in the URL`, async () => {
          await pressPreset(label);

          const expected = periodForPreset(ids[index]);
          expect(lastRequestedPeriod()).toEqual(expected);
          expect(router.url).toBe(
            `/reports/revenue?startDate=${expected.startDate}&endDate=${expected.endDate}`,
          );
        });
      },
    );

    it("marks only the active shortcut as pressed", async () => {
      await pressPreset("Este mês");

      const pressed = queryAll("button[aria-pressed='true']").map((b) =>
        b.textContent?.trim(),
      );
      expect(pressed).toEqual(["Este mês"]);
    });

    it("marks none when the period is custom", () => {
      expect(queryAll("button[aria-pressed='true']").length).toBe(0);
    });
  });

  describe("validation", () => {
    beforeEach(() =>
      open("/reports/revenue?startDate=2026-11-05&endDate=2026-11-20"),
    );

    it("blocks a start after the end, with the message and no request", async () => {
      reportService.revenue.calls.reset();

      type("startDate", "2026-12-10");
      type("endDate", "2026-12-01");
      await submit();

      expect(text()).toContain(
        "A data inicial não pode ser posterior à data final",
      );
      expect(reportService.revenue).not.toHaveBeenCalled();
      expect(router.url).toBe(
        "/reports/revenue?startDate=2026-11-05&endDate=2026-11-20",
      );
    });

    it("accepts a single day period", async () => {
      type("startDate", "2026-12-10");
      type("endDate", "2026-12-10");
      await submit();

      expect(lastRequestedPeriod()).toEqual({
        startDate: "2026-12-10",
        endDate: "2026-12-10",
      });
    });

    it("requires both dates", async () => {
      reportService.revenue.calls.reset();

      type("startDate", "");
      type("endDate", "");
      await submit();

      expect(text()).toContain("Informe a data inicial");
      expect(text()).toContain("Informe a data final");
      expect(reportService.revenue).not.toHaveBeenCalled();
    });

    it("does not call the API for an inverted period shared in the URL", async () => {
      reportService.revenue.calls.reset();

      await router.navigateByUrl(
        "/reports/revenue?startDate=2026-12-20&endDate=2026-12-01",
      );
      harness.detectChanges();

      expect(reportService.revenue).not.toHaveBeenCalled();
      expect(text()).toContain(
        "A data inicial não pode ser posterior à data final",
      );
      expect(query(".metrics")).toBeNull();
    });
  });

  describe("summary", () => {
    it("shows every metric formatted as currency and count", async () => {
      await open("/reports/revenue?startDate=2026-12-01&endDate=2026-12-20");

      const content = metrics();
      const find = (label: string) =>
        content.find((c) => c.includes(label)) ?? "";
      expect(content.length).toBe(8);
      expect(find("Total faturado")).toMatch(/1\.?000/);
      expect(find("Ordens concluídas")).toContain("4");
      expect(find("Ticket médio")).toMatch(/250/);
      expect(find("Serviços")).toMatch(/400/);
      expect(find("Peças")).toMatch(/700/);
      expect(find("Descontos")).toMatch(/100/);
      expect(find("Custo conhecido")).toMatch(/300/);
      expect(find("Margem")).toMatch(/700/);
      expect(text()).toContain("01/12/2026");
      expect(text()).toContain("20/12/2026");
      expect(text()).toContain("R$");
    });

    it("does not warn when every cost is known", async () => {
      await open("/reports/revenue?startDate=2026-12-01&endDate=2026-12-20");

      expect(query(".cost-warning")).toBeNull();
      expect(metrics().some((m) => m.includes("Margem (parcial)"))).toBeFalse();
    });

    it("warns with the counts when some costs are unknown", async () => {
      reportService.revenue.and.returnValue(
        of({ ...report, itemsWithUnknownCost: 3, ordersWithUnknownCost: 2 }),
      );
      await open("/reports/revenue?startDate=2026-12-01&endDate=2026-12-20");

      const warning = query(".cost-warning")?.textContent ?? "";
      expect(warning).toContain("A margem está incompleta");
      expect(warning).toContain("3 itens em 2 ordens");
      expect(warning).toContain("ignoram esses itens");
      expect(metrics().some((m) => m.includes("Margem (parcial)"))).toBeTrue();
    });

    it("uses the singular for a single item", async () => {
      reportService.revenue.and.returnValue(
        of({ ...report, itemsWithUnknownCost: 1, ordersWithUnknownCost: 1 }),
      );
      await open("/reports/revenue?startDate=2026-12-01&endDate=2026-12-20");

      const warning = query(".cost-warning")?.textContent ?? "";
      expect(warning).toContain("1 item em 1 ordem");
      expect(warning).toContain("não tem custo conhecido");
      expect(warning).toContain("ignoram esse item");
    });

    it("shows zeroes and an empty message for a period without orders", async () => {
      reportService.revenue.and.returnValue(of(emptyReport));
      await open("/reports/revenue?startDate=2026-12-01&endDate=2026-12-20");

      expect(text()).toContain(
        "Nenhuma ordem de serviço concluída neste período",
      );
      expect(metrics().length).toBe(8);
      expect(query(".cost-warning")).toBeNull();
      expect(text()).toContain("Sem movimento");
      expect(query(".margin-rate")?.textContent).toContain("—");
    });

    it("does not show the empty message when there are orders", async () => {
      await open("/reports/revenue?startDate=2026-12-01&endDate=2026-12-20");

      expect(text()).not.toContain("Nenhuma ordem de serviço concluída");
    });
  });

  describe("loading", () => {
    it("shows a loading state until the response arrives", async () => {
      const response = new Subject<RevenueReport>();
      reportService.revenue.and.returnValue(response);
      await open("/reports/revenue?startDate=2026-12-01&endDate=2026-12-20");

      expect(text()).toContain("Carregando faturamento");
      expect(query(".results")?.getAttribute("aria-busy")).toBe("true");
      expect(query(".metrics")).toBeNull();
      expect(
        query<HTMLButtonElement>('button[type="submit"]')?.disabled,
      ).toBeTrue();

      response.next(report);
      response.complete();
      harness.detectChanges();

      expect(text()).not.toContain("Carregando faturamento");
      expect(query(".metrics")).not.toBeNull();
      expect(query(".results")?.getAttribute("aria-busy")).toBe("false");
    });

    it("drops the response of a superseded request", async () => {
      const first = new Subject<RevenueReport>();
      const second = new Subject<RevenueReport>();
      const prior = new Subject<RevenueReport>();
      reportService.revenue.and.returnValues(first, prior, second, of(report));
      await open("/reports/revenue?startDate=2026-12-01&endDate=2026-12-20");
      expect(first.observed).toBeTrue();
      expect(prior.observed).toBeTrue();

      await router.navigateByUrl(
        "/reports/revenue?startDate=2026-11-01&endDate=2026-11-30",
      );
      harness.detectChanges();
      expect(first.observed).toBeFalse();
      expect(prior.observed).toBeFalse();
      first.next({ ...report, orderCount: 99 });
      second.next({ ...report, orderCount: 7 });
      second.complete();
      harness.detectChanges();

      expect(metrics().find((m) => m.includes("Ordens concluídas"))).toContain(
        "7",
      );
    });
  });

  describe("period comparison", () => {
    const previous = { ...report, totalRevenue: 800, orderCount: 5, servicesAmount: 300, costAmount: 400, marginAmount: 400 };

    it("requests the full current month and compares only the elapsed days", async () => {
      reportService.revenue.and.callFake((period) => of({ ...report, ...period }));
      await open("/reports/revenue?startDate=2026-12-01&endDate=2026-12-31");

      expect(reportService.revenue.calls.allArgs()).toEqual([
        [{ startDate: "2026-12-01", endDate: "2026-12-31" }],
        [{ startDate: "2026-11-01", endDate: "2026-11-21" }],
      ]);
      expect(query(".period-title")?.textContent).toContain("31/12/2026");
      expect(query(".comparison-period")?.textContent?.replace(/\s+/g, " ").trim())
        .toBe("Comparação com 01/11/2026 a 21/11/2026 (até hoje)");
      expect(query(".period-note")?.textContent)
        .toBe("Período em andamento: valores até hoje.");
      expect(query(".badge")).not.toBeNull();
    });

    it("requests only the current report and clears variations for a future period", async () => {
      reportService.revenue.and.callFake((period) => of({ ...report, ...period }));
      await open("/reports/revenue?startDate=2026-12-01&endDate=2026-12-20");
      expect(query(".badge")).not.toBeNull();
      reportService.revenue.calls.reset();

      await router.navigateByUrl(
        "/reports/revenue?startDate=2026-12-22&endDate=2026-12-31",
      );
      harness.detectChanges();

      expect(reportService.revenue).toHaveBeenCalledOnceWith({
        startDate: "2026-12-22",
        endDate: "2026-12-31",
      });
      expect(query(".metrics")).not.toBeNull();
      expect(query(".comparison-period")).toBeNull();
      expect(query(".badge")).toBeNull();
      expect(text()).not.toContain("p.p.");
      expect(query(".period-note")?.textContent)
        .toBe("Período em andamento: valores até hoje.");
    });

    it("shows the full previous calendar month for a finished period", async () => {
      reportService.revenue.and.callFake((period) => of({ ...report, ...period }));
      await open("/reports/revenue?startDate=2026-11-01&endDate=2026-11-30");

      expect(reportService.revenue.calls.allArgs()).toEqual([
        [{ startDate: "2026-11-01", endDate: "2026-11-30" }],
        [{ startDate: "2026-10-01", endDate: "2026-10-31" }],
      ]);
      expect(query(".comparison-period")?.textContent?.replace(/\s+/g, " ").trim())
        .toBe("Comparação com 01/10/2026 a 31/10/2026");
      expect(query(".period-note")).toBeNull();
    });

    it("shows the margin rate and percentage point change with accessible text and semantic colors", async () => {
      reportService.revenue.and.returnValues(of(report), of(previous));
      await open("/reports/revenue?startDate=2026-12-01&endDate=2026-12-20");

      expect(query(".highlight .badge.positive .pi-arrow-up")).not.toBeNull();
      expect(query(".summary-card:nth-child(2) .badge.negative")).not.toBeNull();
      expect(query(".highlight .sr-only")?.textContent).toContain("aumento de 25,0% em relação ao período anterior");
      expect(query(".detail-metrics .badge.neutral .pi-arrow-up")).not.toBeNull();
      expect(query(".margin-rate")?.textContent).toMatch(/70[,.]0% do faturado/);
      expect(text()).toContain("+20,0 p.p.");
      expect(queryAll('[role="img"]').length).toBe(2);
      expect(query('[role="img"]')?.getAttribute("aria-label")).toContain("Serviços");
    });

    it("hides the margin comparison when the previous period has unknown costs", async () => {
      reportService.revenue.and.returnValues(of(report), of({ ...previous, itemsWithUnknownCost: 1 }));
      await open("/reports/revenue?startDate=2026-12-01&endDate=2026-12-20");
      expect(text()).not.toContain("p.p.");
      expect(query(".highlight .comparison")).not.toBeNull();
    });

    it("hides the margin comparison when the current period has unknown costs", async () => {
      reportService.revenue.and.returnValues(of({ ...report, itemsWithUnknownCost: 1 }), of(previous));
      await open("/reports/revenue?startDate=2026-12-01&endDate=2026-12-20");
      expect(text()).not.toContain("p.p.");
      expect(query(".cost-warning")).not.toBeNull();
    });

    it("shows new movement and leaves an undefined previous margin rate without a comparison", async () => {
      reportService.revenue.and.returnValues(of(report), of(emptyReport));
      await open("/reports/revenue?startDate=2026-12-01&endDate=2026-12-20");
      expect(query(".highlight .badge")?.textContent).toContain("Novo no período");
      expect(text()).not.toContain("p.p.");
    });

    it("keeps the current report when only the previous request fails", async () => {
      reportService.revenue.and.returnValues(of(report), throwError(() => new HttpErrorResponse({ status: 403 })));
      await open("/reports/revenue?startDate=2026-12-01&endDate=2026-12-20");
      expect(query(".metrics")).not.toBeNull();
      expect(query(".state-error")).toBeNull();
      expect(query(".comparison")).toBeNull();
    });

    it("shows the current permission error even when the previous report succeeds", async () => {
      reportService.revenue.and.returnValues(throwError(() => new HttpErrorResponse({ status: 403 })), of(previous));
      await open("/reports/revenue?startDate=2026-12-01&endDate=2026-12-20");
      expect(query(".state-error")?.textContent).toContain(FORBIDDEN_MESSAGE);
      expect(query(".metrics")).toBeNull();
    });
  });

  describe("errors", () => {
    const failWith = (status: number, error: unknown) =>
      reportService.revenue.and.returnValue(
        throwError(() => new HttpErrorResponse({ status, error })),
      );

    it("shows the message sent by the API", async () => {
      failWith(400, { message: "Data final é obrigatória" });
      await open("/reports/revenue?startDate=2026-12-01&endDate=2026-12-20");

      expect(query(".state-error")?.textContent).toContain(
        "Data final é obrigatória",
      );
      expect(query(".metrics")).toBeNull();
    });

    it("shows a permission message for a 403 without body", async () => {
      failWith(403, null);
      await open("/reports/revenue?startDate=2026-12-01&endDate=2026-12-20");

      expect(query(".state-error")?.textContent).toContain(FORBIDDEN_MESSAGE);
    });

    it("shows a generic message when the API sends none", async () => {
      failWith(500, null);
      await open("/reports/revenue?startDate=2026-12-01&endDate=2026-12-20");

      expect(query(".state-error")?.textContent).toContain(LOAD_ERROR_MESSAGE);
    });

    it("retries after an error", async () => {
      failWith(500, null);
      await open("/reports/revenue?startDate=2026-12-01&endDate=2026-12-20");
      reportService.revenue.and.returnValue(of(report));

      query<HTMLButtonElement>(".state-error button")?.click();
      harness.detectChanges();

      expect(query(".state-error")).toBeNull();
      expect(query(".metrics")).not.toBeNull();
    });

    it("does not retry an inverted period", async () => {
      await open("/reports/revenue?startDate=2026-12-20&endDate=2026-12-01");
      reportService.revenue.calls.reset();

      const component = harness.routeDebugElement
        ?.componentInstance as RevenueReportComponent;
      component.reload();

      expect(reportService.revenue).not.toHaveBeenCalled();
    });
  });
  it("exports the loaded report and prints it", async () => {
    await open("/reports/revenue?startDate=2026-12-01&endDate=2026-12-20");
    const exporter = spyOn(TestBed.inject(ExportService), "rows").and.returnValue(of({ count: 1, done: true, warning: "" }));
    query<HTMLButtonElement>("app-export-button button")?.click();
    expect(exporter).toHaveBeenCalledWith("faturamento", [report], jasmine.any(Array));
    const printer = spyOn(TestBed.inject(PrintService), "print");
    query<HTMLButtonElement>("button[aria-label='Imprimir / PDF']")?.click();
    expect(printer).toHaveBeenCalled();
  });
});
