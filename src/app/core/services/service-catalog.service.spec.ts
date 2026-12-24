import { TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { environment } from "@env/environment";
import { ServiceCatalogService } from "./service-catalog.service";

describe("ServiceCatalogService", () => {
  let service: ServiceCatalogService;
  let http: HttpTestingController;
  const url = `${environment.apiUrl}/service-catalog`;
  const item = { name: "Revisao", defaultPrice: 50 };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ServiceCatalogService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("loads a filtered page", () => {
    service.findAll(1, 20, "test", false).subscribe();
    const request = http.expectOne(req => req.url === url);
    expect(request.request.params.get("page")).toBe("1");
    expect(request.request.params.get("size")).toBe("20");
    expect(request.request.params.get("search")).toBe("test");
    expect(request.request.params.get("active")).toBe("false");
    request.flush({ content: [], totalPages: 0, totalElements: 0, number: 1, size: 20 });
  });

  it("loads all active pages", () => {
    service.findAllActive().subscribe(items => expect(items.length).toBe(2));
    const first = http.expectOne(req => req.url === url && req.params.get("page") === "0");
    expect(first.request.params.get("active")).toBe("true");
    first.flush({ content: [item], totalPages: 2, number: 0 });
    http.expectOne(req => req.url === url && req.params.get("page") === "1").flush({ content: [item], totalPages: 2, number: 1 });
  });

  it("creates, updates and toggles status", () => {
    service.create(item).subscribe();
    const create = http.expectOne(url);
    expect(create.request.method).toBe("POST");
    expect(create.request.body).toEqual(item);
    create.flush(item);
    service.update(1, item).subscribe();
    const update = http.expectOne(`${url}/1`);
    expect(update.request.method).toBe("PUT");
    update.flush(item);
    service.toggleStatus(1).subscribe();
    const toggle = http.expectOne(`${url}/1/toggle-status`);
    expect(toggle.request.method).toBe("PATCH");
    toggle.flush(item);
    service.findById(1).subscribe();
    http.expectOne(`${url}/1`).flush(item);
  });
});
