import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { environment } from "@env/environment";
import { SaleService } from "./sale.service";

describe("SaleService", () => {
  let service: SaleService;
  let http: HttpTestingController;
  const url = `${environment.apiUrl}/sales`;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(SaleService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("sends pagination, filters and sorting", () => {
    service.findAll({
      page: 1, size: 20, status: "COMPLETED", clientId: 3, search: "Filtro",
      createdFrom: "2026-12-01", createdTo: "2026-12-23", sort: { field: "totalAmount", direction: "asc" },
    }).subscribe();
    const request = http.expectOne(req => req.url === url);
    expect(request.request.params.get("page")).toBe("1");
    expect(request.request.params.get("size")).toBe("20");
    expect(request.request.params.get("status")).toBe("COMPLETED");
    expect(request.request.params.get("clientId")).toBe("3");
    expect(request.request.params.get("search")).toBe("Filtro");
    expect(request.request.params.get("createdFrom")).toBe("2026-12-01");
    expect(request.request.params.get("createdTo")).toBe("2026-12-23");
    expect(request.request.params.get("sort")).toBe("totalAmount,asc");
    request.flush({ content: [], totalElements: 0 });
  });

  it("loads a single sale and sends the cancellation reason", () => {
    service.findById(4).subscribe();
    http.expectOne(`${url}/4`).flush({ id: 4 });
    service.cancel(4, "Venda duplicada").subscribe();
    const request = http.expectOne(`${url}/4/cancel`);
    expect(request.request.method).toBe("POST");
    expect(request.request.body).toEqual({ reason: "Venda duplicada" });
    request.flush({ id: 4, status: "CANCELLED" });
  });
});
