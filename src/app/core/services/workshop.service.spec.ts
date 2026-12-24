import { TestBed } from "@angular/core/testing";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { WorkshopService } from "./workshop.service";
import { EMPTY_WORKSHOP } from "@core/config/workshop";
import { environment } from "@env/environment";
import { provideHttpClient, withInterceptorsFromDi } from "@angular/common/http";

describe("WorkshopService", () => {
  let service: WorkshopService;
  let http: HttpTestingController;
  const url = `${environment.apiUrl}/workshop`;
  const settings = { ...EMPTY_WORKSHOP, name: "Oficina" };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [], providers: [provideHttpClient(withInterceptorsFromDi()), provideHttpClientTesting()] });
    service = TestBed.inject(WorkshopService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("loads and caches even empty settings", () => {
    service.get().subscribe((result) => expect(result).toEqual(EMPTY_WORKSHOP));
    const request = http.expectOne(url);
    expect(request.request.method).toBe("GET");
    request.flush(EMPTY_WORKSHOP);
    service.get().subscribe((result) => expect(result).toEqual(EMPTY_WORKSHOP));
    http.expectNone(url);
    expect(service.settings()).toEqual(EMPTY_WORKSHOP);
  });

  it("updates settings and invalidates the cache", () => {
    service.get().subscribe();
    http.expectOne(url).flush(EMPTY_WORKSHOP);
    service.update(settings).subscribe((result) => expect(result).toEqual(settings));
    const put = http.expectOne(url);
    expect(put.request.method).toBe("PUT");
    expect(put.request.body).toEqual(settings);
    put.flush(settings);
    expect(service.settings()).toBeNull();
    service.get().subscribe();
    http.expectOne(url).flush(settings);
    expect(service.settings()).toEqual(settings);
  });

  it("retains cached settings after a failed update", () => {
    service.get().subscribe();
    http.expectOne(url).flush(settings);
    service.update(EMPTY_WORKSHOP).subscribe({ error: () => expect(service.settings()).toEqual(settings) });
    http.expectOne(url).flush({}, { status: 400, statusText: "Bad Request" });
  });
});

