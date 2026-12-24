import { TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { environment } from "@env/environment";
import { FiscalService } from "./fiscal.service";

describe("FiscalService", () => {
  let service: FiscalService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(FiscalService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("queries municipalities by UF, term and limit", () => {
    const municipality = { code: "4314902", name: "Porto Alegre", state: "RS" };
    service.municipalities("RS", "porto").subscribe(result => expect(result).toEqual([municipality]));
    const request = http.expectOne(req => req.url === `${environment.apiUrl}/fiscal/municipalities`);
    expect(request.request.params.get("state")).toBe("RS");
    expect(request.request.params.get("search")).toBe("porto");
    expect(request.request.params.get("limit")).toBe("20");
    request.flush([municipality]);
  });

  it("loads readiness", () => {
    const readiness = { workshop: { ready: false, missing: ["IE"] }, products: { total: 0, ready: 0, missing: [] }, clients: { total: 0, ready: 0, missing: [] } };
    service.readiness().subscribe(result => expect(result).toEqual(readiness));
    http.expectOne(`${environment.apiUrl}/fiscal/readiness`).flush(readiness);
  });
});
