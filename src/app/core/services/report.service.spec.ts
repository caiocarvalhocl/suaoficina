import { TestBed } from "@angular/core/testing";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { environment } from "@env/environment";
import { ReportService, RevenueReport } from "./report.service";
import { provideHttpClient, withInterceptorsFromDi } from "@angular/common/http";

describe("ReportService", () => {
  let service: ReportService;
  let httpMock: HttpTestingController;

  const report: RevenueReport = {
    startDate: "2026-12-01",
    endDate: "2026-12-31",
    orderCount: 2,
    totalRevenue: 500,
    averageTicket: 250,
    servicesAmount: 200,
    partsAmount: 350,
    discountAmount: 50,
    costAmount: 120,
    marginAmount: 380,
    itemsWithUnknownCost: 1,
    ordersWithUnknownCost: 1,
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [], providers: [provideHttpClient(withInterceptorsFromDi()), provideHttpClientTesting()] });
    service = TestBed.inject(ReportService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it("requests receipts for the selected period", () => {
    service.receipts({ startDate: "2026-12-01", endDate: "2026-12-20" }).subscribe();
    const request = httpMock.expectOne(r => r.url === `${environment.apiUrl}/reports/receipts`);
    expect(request.request.params.get("startDate")).toBe("2026-12-01");
    expect(request.request.params.get("endDate")).toBe("2026-12-20");
    request.flush({ byMethod: [] });
  });

  it("requests delinquency with pagination and filters", () => {
    service.delinquency(2, 20, "Maria", 10).subscribe();
    const request = httpMock.expectOne(r => r.url === `${environment.apiUrl}/reports/delinquency`);
    expect(request.request.params.get("page")).toBe("2");
    expect(request.request.params.get("size")).toBe("20");
    expect(request.request.params.get("search")).toBe("Maria");
    expect(request.request.params.get("minDaysOverdue")).toBe("10");
    request.flush({ content: [], totalBalance: 0, clientCount: 0 });
  });

  it("requests daily cash for the selected date", () => {
    service.dailyCash("2026-12-20").subscribe();
    const request = httpMock.expectOne(r => r.url === `${environment.apiUrl}/reports/daily-cash`);
    expect(request.request.params.get("date")).toBe("2026-12-20");
    request.flush({ byMethod: [], payablesByMethod: [] });
  });

  it("requests the revenue report with the period as query params", () => {
    let result: RevenueReport | undefined;
    service
      .revenue({ startDate: "2026-12-01", endDate: "2026-12-31" })
      .subscribe((value) => (result = value));

    const req = httpMock.expectOne(
      (r) => r.url === `${environment.apiUrl}/reports/revenue`,
    );
    expect(req.request.method).toBe("GET");
    expect(req.request.params.get("startDate")).toBe("2026-12-01");
    expect(req.request.params.get("endDate")).toBe("2026-12-31");
    req.flush(report);

    expect(result).toEqual(report);
  });

  it("propagates the API error", () => {
    let status: number | undefined;
    let message: string | undefined;
    service
      .revenue({ startDate: "2026-12-31", endDate: "2026-12-01" })
      .subscribe({
        error: (error) => {
          status = error.status;
          message = error.error.message;
        },
      });

    httpMock
      .expectOne((r) => r.url === `${environment.apiUrl}/reports/revenue`)
      .flush(
        { message: "A data inicial não pode ser posterior à data final" },
        { status: 400, statusText: "Bad Request" },
      );

    expect(status).toBe(400);
    expect(message).toBe("A data inicial não pode ser posterior à data final");
  });
  it("requests productivity with from and to", () => {
    service.mechanics({ startDate: "2026-12-01", endDate: "2026-12-31" }).subscribe();
    const request = httpMock.expectOne(r => r.url === `${environment.apiUrl}/reports/mechanics`);
    expect(request.request.params.get("from")).toBe("2026-12-01");
    expect(request.request.params.get("to")).toBe("2026-12-31");
    request.flush({ mechanics: [], totals: {} });
  });
});
