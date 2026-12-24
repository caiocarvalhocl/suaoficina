import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { environment } from "@env/environment";
import { PayableService, PayableRequest } from "./payable.service";

describe("PayableService", () => {
  let service: PayableService;
  let http: HttpTestingController;
  const url = `${environment.apiUrl}/payables`;
  const item: PayableRequest = { description: "Aluguel", supplierId: null, amount: 500, dueDate: "2026-12-20", notes: "", invoiceNumber: "" };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(PayableService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("lists overdue payables with pagination and sorting", () => {
    service.findAll(1, 20, { status: "OPEN", overdue: true, supplierId: 4, dueFrom: "2026-12-01", dueTo: "", search: "Aluguel" }).subscribe();
    const request = http.expectOne(r => r.url === url);
    expect(request.request.params.get("overdue")).toBe("true");
    expect(request.request.params.get("supplierId")).toBe("4");
    expect(request.request.params.get("sort")).toBe("dueDate,asc");
    expect(request.request.params.get("page")).toBe("1");
    expect(request.request.params.has("dueTo")).toBeFalse();
    request.flush({ content: [] });
  });

  it("creates, retrieves and updates a payable", () => {
    service.create(item).subscribe();
    const create = http.expectOne(url);
    expect(create.request.method).toBe("POST");
    expect(create.request.body).toEqual(item);
    create.flush(item);
    service.findById(4).subscribe();
    http.expectOne(url + "/4").flush(item);
    service.update(4, item).subscribe();
    const update = http.expectOne(url + "/4");
    expect(update.request.method).toBe("PUT");
    update.flush(item);
  });

  it("registers payment and cancels with a reason", () => {
    const payment = { paidAt: "2026-12-20T12:00", paidAmount: 500, paymentMethod: "PIX" as const };
    service.pay(4, payment).subscribe();
    const pay = http.expectOne(url + "/4/pay");
    expect(pay.request.body).toEqual(payment);
    pay.flush(item);
    service.cancel(5, "Duplicada").subscribe();
    const cancel = http.expectOne(url + "/5/cancel");
    expect(cancel.request.body).toEqual({ reason: "Duplicada" });
    cancel.flush(item);
  });

  it("loads the financial summary", () => {
    service.summary().subscribe();
    http.expectOne(url + "/summary").flush({ openCount: 0 });
  });
});
