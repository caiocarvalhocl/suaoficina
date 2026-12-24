import { TestBed } from "@angular/core/testing";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { environment } from "@env/environment";
import { Payment, PaymentService } from "./payment.service";
import { provideHttpClient, withInterceptorsFromDi } from "@angular/common/http";

describe("PaymentService", () => {
  let service: PaymentService;
  let httpMock: HttpTestingController;
  const url = `${environment.apiUrl}/service-orders/7/payments`;

  const payment: Payment = {
    id: 3,
    serviceOrderId: 7,
    amount: 100,
    method: "PIX",
    paidAt: "2026-12-01T10:00:00",
    userId: 1,
    userName: "Administrador Demo",
    createdAt: "2026-12-01T10:00:00",
    reversed: false,
    reversalRequestPending: false,
    reversedAt: null,
    reversedByUserId: null,
    reversedByUserName: null,
    reversalReason: null,
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
    imports: [],
    providers: [PaymentService, provideHttpClient(withInterceptorsFromDi()), provideHttpClientTesting()]
});
    service = TestBed.inject(PaymentService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it("lists the payments of an order", () => {
    service.findByOrder(7).subscribe((res) => expect(res).toEqual([payment]));

    const req = httpMock.expectOne(url);
    expect(req.request.method).toBe("GET");
    req.flush([payment]);
  });

  it("registers a payment with the amount, the method and the date", () => {
    const request = { amount: 100, method: "PIX" as const, paidAt: "2026-12-01T10:00:00" };
    service.register(7, request).subscribe((res) => expect(res).toEqual(payment));

    const req = httpMock.expectOne(url);
    expect(req.request.method).toBe("POST");
    expect(req.request.body).toEqual(request);
    expect(req.request.headers.has("Idempotency-Key")).toBeFalse();
    req.flush(payment);
  });

  it("sends the idempotency key and accepts a replay response", () => {
    const request = { amount: 100, method: "PIX" as const };
    const key = "payment-key_123";
    service.register(7, request, key).subscribe((res) => expect(res).toEqual(payment));

    const req = httpMock.expectOne(url);
    expect(req.request.method).toBe("POST");
    expect(req.request.headers.get("Idempotency-Key")).toBe(key);
    expect(req.request.body).toEqual(request);
    req.flush(payment, { status: 200, statusText: "OK" });
  });

  it("uses the reversal request endpoints", () => {
    service.requestReversal(7, 3, "Engano").subscribe();
    const request = httpMock.expectOne(`${url}/3/reversal-requests`);
    expect(request.request.method).toBe("POST");
    expect(request.request.body).toEqual({ reason: "Engano" });
    request.flush({});
    service.listByOrder(7).subscribe();
    httpMock.expectOne(`${url}/reversal-requests`).flush([]);
    const globalUrl = `${environment.apiUrl}/payment-reversal-requests`;
    service.listPending(1, 5).subscribe();
    const pending = httpMock.expectOne(req => req.url === globalUrl);
    expect(pending.request.params.get("status")).toBe("PENDING");
    expect(pending.request.params.get("page")).toBe("1");
    expect(pending.request.params.get("size")).toBe("5");
    expect(pending.request.params.get("sort")).toBe("requestedAt,asc");
    pending.flush({});
    service.approve(4).subscribe();
    const approval = httpMock.expectOne(`${globalUrl}/4/approve`);
    expect(approval.request.method).toBe("POST");
    approval.flush({});
    service.deny(4, "Motivo").subscribe();
    const denial = httpMock.expectOne(`${globalUrl}/4/deny`);
    expect(denial.request.body).toEqual({ reason: "Motivo" });
    denial.flush({});
  });

  it("reverses a payment sending only the reason", () => {
    service.reverse(7, 3, "Valor errado").subscribe();

    const req = httpMock.expectOne(`${url}/3/reversal`);
    expect(req.request.method).toBe("POST");
    expect(req.request.body).toEqual({ reason: "Valor errado" });
    req.flush({ ...payment, reversed: true });
  });
});
