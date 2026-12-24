import { TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { environment } from "@env/environment";
import { DashboardService, DashboardSummary } from "./dashboard.service";

describe("DashboardService", () => {
  let service: DashboardService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(DashboardService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it("requests the complete dashboard summary", () => {
    const summary: DashboardSummary = {
      pendingCounts: { QUOTE: 0, OPEN: 0, IN_PROGRESS: 0, WAITING_PARTS: 0 },
      recentOrders: [],
      lowStockCount: 0,
      lowStockProducts: [],
      revisions: { content: [], totalElements: 0, totalPages: 0, number: 0, size: 10 },
    };
    service.summary().subscribe(result => expect(result).toEqual(summary));
    const request = httpMock.expectOne(`${environment.apiUrl}/dashboard/summary`);
    expect(request.request.method).toBe("GET");
    request.flush(summary);
  });
});
