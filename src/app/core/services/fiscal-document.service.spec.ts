import { TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { environment } from "@env/environment";
import { FiscalDocumentService, saveFiscalXml } from "./fiscal-document.service";

describe("FiscalDocumentService", () => {
  let service: FiscalDocumentService;
  let http: HttpTestingController;
  const base = environment.apiUrl;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(FiscalDocumentService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("emits and lists documents for an order", () => {
    service.emit(1, "NFE").subscribe();
    const emit = http.expectOne(base + "/service-orders/1/fiscal-documents");
    expect(emit.request.method).toBe("POST");
    expect(emit.request.body).toEqual({ type: "NFE" });
    emit.flush({}, { status: 201, statusText: "Created" });
    service.listByOrder(1).subscribe(rows => expect(rows).toEqual([]));
    http.expectOne(base + "/service-orders/1/fiscal-documents").flush([]);
  });

  it("passes filters, page and sort", () => {
    service.list({ type: "NFSE", status: "CANCELLED_SIMULATED", from: "2026-01-01", to: "2026-02-01", page: 2, sort: { field: "total", direction: "asc" } }).subscribe();
    const req = http.expectOne(row => row.url === base + "/fiscal-documents");
    expect(req.request.params.get("type")).toBe("NFSE");
    expect(req.request.params.get("page")).toBe("2");
    expect(req.request.params.get("sort")).toBe("total,asc");
    expect(req.request.params.get("to")).toBe("2026-02-01");
    req.flush({});
  });

  it("downloads plain and batch XML and cancels", () => {
    for (const wrap of ["none", "batch"] as const) {
      service.downloadXml(3, wrap).subscribe(xml => expect(xml).toBe("<xml/>"));
      const req = http.expectOne(base + "/fiscal-documents/3/xml?wrap=" + wrap);
      expect(req.request.responseType).toBe("text");
      req.flush("<xml/>");
    }
    service.cancel(3, "Justificativa válida").subscribe();
    const cancel = http.expectOne(base + "/fiscal-documents/3/cancel");
    expect(cancel.request.body).toEqual({ reason: "Justificativa válida" });
    cancel.flush({});
  });

  it("creates an XML download", () => {
    spyOn(URL, "createObjectURL").and.returnValue("blob:test");
    spyOn(HTMLAnchorElement.prototype, "click");
    saveFiscalXml("<xml/>", 3, "batch");
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
  });
});

