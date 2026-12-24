import { TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { environment } from "@env/environment";
import { PublicQuoteService } from "./public-quote.service";
import { ServiceOrderService } from "./service-order.service";

describe("Quote services", () => {
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it("requests and decides a public quote", () => {
    const service = TestBed.inject(PublicQuoteService);
    const url = `${environment.apiUrl}/public/quotes/demo%2Ftoken`;
    service.get("demo/token").subscribe();
    const get = http.expectOne(url);
    expect(get.request.method).toBe("GET");
    get.flush({});
    service.approve("demo/token").subscribe();
    const approve = http.expectOne(`${url}/approve`);
    expect(approve.request.method).toBe("POST");
    approve.flush({});
    service.reject("demo/token", "Motivo").subscribe();
    const reject = http.expectOne(`${url}/reject`);
    expect(reject.request.body).toEqual({ reason: "Motivo" });
    reject.flush({});
    service.reject("demo/token").subscribe();
    const empty = http.expectOne(`${url}/reject`);
    expect(empty.request.body).toEqual({});
    empty.flush({});
  });

  it("creates and consults an order link", () => {
    const service = TestBed.inject(ServiceOrderService);
    const url = `${environment.apiUrl}/service-orders/1/quote-link`;
    service.createQuoteLink(1).subscribe();
    const create = http.expectOne(url);
    expect(create.request.method).toBe("POST");
    create.flush({});
    service.getQuoteLink(1).subscribe();
    const get = http.expectOne(url);
    expect(get.request.method).toBe("GET");
    get.flush({});
  });
});
