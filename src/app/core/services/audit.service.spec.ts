import { TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { environment } from "@env/environment";
import { AuditService } from "./audit.service";

describe("AuditService", () => {
  it("sends audit filters and retrieves event types", () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const service = TestBed.inject(AuditService);
    const http = TestBed.inject(HttpTestingController);
    service.list({ event: "LOGIN_SUCCESS", actorId: 1, from: "2026-12-01", to: "2026-12-22", page: 1, size: 10, sort: { field: "occurredAt", direction: "desc" } }).subscribe();
    const request = http.expectOne(req => req.url === `${environment.apiUrl}/audit-events`);
    expect(request.request.params.get("actorId")).toBe("1");
    expect(request.request.params.get("event")).toBe("LOGIN_SUCCESS");
    expect(request.request.params.get("sort")).toBe("occurredAt,desc");
    request.flush({ content: [], totalElements: 0 });
    service.types().subscribe();
    http.expectOne(`${environment.apiUrl}/audit-events/types`).flush(["LOGIN_SUCCESS"]);
    http.verify();
  });
});
