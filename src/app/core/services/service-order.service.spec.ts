import { TestBed } from "@angular/core/testing";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import {
  ServiceOrderService,
  ServiceOrder,
  ServiceOrderItem,
} from "./service-order.service";
import { Page } from "@shared/types/Page";
import { environment } from "@env/environment";
import { provideHttpClient, withInterceptorsFromDi } from "@angular/common/http";

describe("ServiceOrderService", () => {
  let service: ServiceOrderService;
  let httpMock: HttpTestingController;
  const apiUrl = `${environment.apiUrl}/service-orders`;

  const mockOrder: ServiceOrder = {
    id: 1,
    clientId: 1,
    clientName: "João",
    vehicleId: 10,
    vehiclePlate: "ABC-1234",
    status: "OPEN",
    entryMileage: 15000,
    discountAmount: 0,
    totalAmount: 250,
    items: [],
  };

  const mockPage: Page<ServiceOrder> = {
    content: [mockOrder],
    totalElements: 1,
    totalPages: 1,
    size: 20,
    number: 0,
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
    imports: [],
    providers: [ServiceOrderService, provideHttpClient(withInterceptorsFromDi()), provideHttpClientTesting()]
});
    service = TestBed.inject(ServiceOrderService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it("should be created", () => {
    expect(service).toBeTruthy();
  });

  it("requests a completion notification resend", () => {
    service.resendNotification(1).subscribe();
    const request = httpMock.expectOne(`${apiUrl}/1/notifications/resend`);
    expect(request.request.method).toBe("POST");
    expect(request.request.body).toBeNull();
    request.flush(null, { status: 202, statusText: "Accepted" });
  });

  describe("findAll", () => {
    const send = (query: Parameters<ServiceOrderService["findAll"]>[0]) => {
      service.findAll(query).subscribe();
      return httpMock.expectOne((r) => r.url === apiUrl);
    };

    it("should default to the first page of 20 and omit every filter", () => {
      service.findAll().subscribe((res) => expect(res).toEqual(mockPage));
      const req = httpMock.expectOne((r) => r.url === apiUrl);
      expect(req.request.method).toBe("GET");
      expect(req.request.params.keys().sort()).toEqual(["page", "size"]);
      expect(req.request.params.get("page")).toBe("0");
      expect(req.request.params.get("size")).toBe("20");
      req.flush(mockPage);
    });

    it("should include search and status when provided", () => {
      const req = send({ page: 2, size: 10, search: "honda", status: "OPEN" });
      expect(req.request.params.get("page")).toBe("2");
      expect(req.request.params.get("size")).toBe("10");
      expect(req.request.params.get("search")).toBe("honda");
      expect(req.request.params.get("status")).toBe("OPEN");
      req.flush(mockPage);
    });

    it("should send the payment status when provided", () => {
      const req = send({ status: "COMPLETED", paymentStatus: "PARTIAL" });
      expect(req.request.params.get("status")).toBe("COMPLETED");
      expect(req.request.params.get("paymentStatus")).toBe("PARTIAL");
      req.flush(mockPage);
    });

    it("should send the responsible and the cancellation request filters", () => {
      const req = send({ responsibleId: 7, cancellationRequested: true });
      expect(req.request.params.get("responsibleId")).toBe("7");
      expect(req.request.params.get("cancellationRequested")).toBe("true");
      req.flush(mockPage);
    });

    it("should send cancellationRequested=false to hide the pending ones", () => {
      const req = send({ cancellationRequested: false });
      expect(req.request.params.get("cancellationRequested")).toBe("false");
      req.flush(mockPage);
    });

    it("should send the client, vehicle and product filters", () => {
      const req = send({ clientId: 5, vehicleId: 9, productId: 3 });
      expect(req.request.params.get("clientId")).toBe("5");
      expect(req.request.params.get("vehicleId")).toBe("9");
      expect(req.request.params.get("productId")).toBe("3");
      req.flush(mockPage);
    });

    it("should send all periods as yyyy-MM-dd", () => {
      const req = send({
        createdFrom: "2026-12-01",
        createdTo: "2026-12-20",
        completedFrom: "2026-11-01",
        completedTo: "2026-11-30",
        expectedFrom: "2026-12-21",
        expectedTo: "2026-12-27",
      });
      expect(req.request.params.get("createdFrom")).toBe("2026-12-01");
      expect(req.request.params.get("createdTo")).toBe("2026-12-20");
      expect(req.request.params.get("completedFrom")).toBe("2026-11-01");
      expect(req.request.params.get("completedTo")).toBe("2026-11-30");
      expect(req.request.params.get("expectedFrom")).toBe("2026-12-21");
      expect(req.request.params.get("expectedTo")).toBe("2026-12-27");
      req.flush(mockPage);
    });

    it("should send the sort as field,direction", () => {
      const req = send({ sort: { field: "client.name", direction: "desc" } });
      expect(req.request.params.get("sort")).toBe("client.name,desc");
      req.flush(mockPage);
    });

    it("should sort by expected delivery", () => {
      const req = send({ sort: { field: "expectedDeliveryAt", direction: "asc" } });
      expect(req.request.params.get("sort")).toBe("expectedDeliveryAt,asc");
      req.flush(mockPage);
    });

    it("should omit filters that are null or empty", () => {
      const req = send({
        search: "",
        status: null,
        paymentStatus: null,
        responsibleId: null,
        cancellationRequested: null,
        clientId: null,
        vehicleId: null,
        productId: null,
        createdFrom: null,
        createdTo: null,
        completedFrom: null,
        completedTo: null,
        sort: null,
      });
      expect(req.request.params.keys().sort()).toEqual(["page", "size"]);
      req.flush(mockPage);
    });
  });

  it("findById should GET by id", () => {
    service.findById(1).subscribe((res) => expect(res).toEqual(mockOrder));
    const req = httpMock.expectOne(`${apiUrl}/1`);
    expect(req.request.method).toBe("GET");
    req.flush(mockOrder);
  });

  it("findByVehicle should GET the vehicle sub-resource with paging", () => {
    service.findByVehicle(10, 0, 20).subscribe();
    const req = httpMock.expectOne(
      (r) => r.url === `${apiUrl}/vehicle/10` && r.params.get("page") === "0",
    );
    expect(req.request.method).toBe("GET");
    expect(req.request.params.has("sort")).toBeFalse();
    req.flush(mockPage);
  });

  it("findByVehicle should send the sort when given", () => {
    service.findByVehicle(10, 0, 20, { field: "totalAmount", direction: "asc" }).subscribe();
    const req = httpMock.expectOne((r) => r.url === `${apiUrl}/vehicle/10`);
    expect(req.request.params.get("sort")).toBe("totalAmount,asc");
    req.flush(mockPage);
  });

  it("create should POST the request body", () => {
    const body = { clientId: 1, vehicleId: 10, items: [] };
    service.create(body).subscribe((res) => expect(res).toEqual(mockOrder));
    const req = httpMock.expectOne(apiUrl);
    expect(req.request.method).toBe("POST");
    expect(req.request.body).toEqual(body);
    req.flush(mockOrder);
  });

  it("update should PUT to the id resource", () => {
    const body = { clientId: 1, vehicleId: 10 };
    service.update(1, body).subscribe();
    const req = httpMock.expectOne(`${apiUrl}/1`);
    expect(req.request.method).toBe("PUT");
    req.flush(mockOrder);
  });

  it("addItem should POST to the items sub-resource", () => {
    const item: ServiceOrderItem = {
      type: "SERVICE",
      description: "Troca de óleo",
      quantity: 1,
      unitPrice: 80,
    };
    service.addItem(1, item).subscribe();
    const req = httpMock.expectOne(`${apiUrl}/1/items`);
    expect(req.request.method).toBe("POST");
    expect(req.request.body).toEqual(item);
    req.flush(mockOrder);
  });

  it("removeItem should DELETE the specific item", () => {
    service.removeItem(1, 5).subscribe();
    const req = httpMock.expectOne(`${apiUrl}/1/items/5`);
    expect(req.request.method).toBe("DELETE");
    req.flush(mockOrder);
  });

  it("changeStatus should PATCH the status resource with the new status", () => {
    service.changeStatus(1, "COMPLETED").subscribe();
    const req = httpMock.expectOne(`${apiUrl}/1/status`);
    expect(req.request.method).toBe("PATCH");
    expect(req.request.body).toEqual({ status: "COMPLETED" });
    req.flush(mockOrder);
  });

  it("approve should POST the approval resource without a body", () => {
    service.approve(1).subscribe((order) => expect(order.status).toBe("OPEN"));
    const req = httpMock.expectOne(`${apiUrl}/1/approval`);
    expect(req.request.method).toBe("POST");
    expect(req.request.body).toBeNull();
    req.flush({ ...mockOrder, status: "OPEN" });
  });

  it("reject should POST the rejection resource with the reason", () => {
    service.reject(1, "Cliente achou caro").subscribe();
    const req = httpMock.expectOne(`${apiUrl}/1/rejection`);
    expect(req.request.method).toBe("POST");
    expect(req.request.body).toEqual({ reason: "Cliente achou caro" });
    req.flush({ ...mockOrder, status: "REJECTED" });
  });

  it("reject should POST an empty body when there is no reason", () => {
    service.reject(1).subscribe();
    const req = httpMock.expectOne(`${apiUrl}/1/rejection`);
    expect(req.request.body).toEqual({});
    req.flush({ ...mockOrder, status: "REJECTED" });
  });

  it("findDecisions should GET the decision history of the order", () => {
    service.findDecisions(1).subscribe((decisions) => expect(decisions.length).toBe(1));
    const req = httpMock.expectOne(`${apiUrl}/1/decisions`);
    expect(req.request.method).toBe("GET");
    req.flush([
      {
        id: 1,
        serviceOrderId: 1,
        decision: "APPROVED",
        decidedAt: "2026-01-01T10:00:00",
        decidedByUserId: 1,
        decidedByUserName: "Admin",
        totalAmount: 100,
        reason: null,
      },
    ]);
  });

  it("findCancellationRequests should GET the cancellation history of the order", () => {
    service
      .findCancellationRequests(1)
      .subscribe((requests) => expect(requests[0].status).toBe("PENDING"));
    const req = httpMock.expectOne(`${apiUrl}/1/cancellation-requests`);
    expect(req.request.method).toBe("GET");
    req.flush([
      {
        id: 1,
        serviceOrderId: 1,
        reason: "Cliente desistiu",
        status: "PENDING",
        requestedByUserId: 3,
        requestedByUserName: "Mecânico Demo",
        requestedAt: "2026-01-01T10:00:00",
        decidedByUserId: null,
        decidedByUserName: null,
        decidedAt: null,
        decisionReason: null,
      },
    ]);
  });

  it("requestCancellation should POST the reason", () => {
    service.requestCancellation(1, "Cliente desistiu").subscribe();
    const req = httpMock.expectOne(`${apiUrl}/1/cancellation-requests`);
    expect(req.request.method).toBe("POST");
    expect(req.request.body).toEqual({ reason: "Cliente desistiu" });
    req.flush({ ...mockOrder, cancellationRequestPending: true });
  });

  it("approveCancellation should POST the approval resource without a body", () => {
    service.approveCancellation(1).subscribe((order) => expect(order.status).toBe("CANCELLED"));
    const req = httpMock.expectOne(`${apiUrl}/1/cancellation-requests/approval`);
    expect(req.request.method).toBe("POST");
    expect(req.request.body).toBeNull();
    req.flush({ ...mockOrder, status: "CANCELLED" });
  });

  it("denyCancellation should POST the denial resource with the reason", () => {
    service.denyCancellation(1, "Peça já instalada").subscribe();
    const req = httpMock.expectOne(`${apiUrl}/1/cancellation-requests/denial`);
    expect(req.request.method).toBe("POST");
    expect(req.request.body).toEqual({ reason: "Peça já instalada" });
    req.flush(mockOrder);
  });

  it("denyCancellation should POST an empty body when there is no reason", () => {
    service.denyCancellation(1).subscribe();
    const req = httpMock.expectOne(`${apiUrl}/1/cancellation-requests/denial`);
    expect(req.request.body).toEqual({});
    req.flush(mockOrder);
  });

  it("countByStatus should GET count with the status param", () => {
    service
      .countByStatus("OPEN")
      .subscribe((res) => expect(res).toEqual({ count: 3 }));
    const req = httpMock.expectOne(
      (r) => r.url === `${apiUrl}/count` && r.params.get("status") === "OPEN",
    );
    req.flush({ count: 3 });
  });
});
