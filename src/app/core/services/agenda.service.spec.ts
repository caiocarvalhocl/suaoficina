import { TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { environment } from "@env/environment";
import { AgendaResponse, AgendaService } from "./agenda.service";

describe("AgendaService", () => {
  it("requests the inclusive local date range", () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const service = TestBed.inject(AgendaService);
    const http = TestBed.inject(HttpTestingController);
    const response: AgendaResponse = {
      from: "2026-12-21", to: "2026-12-27", days: [],
      overdue: [], overdueTotal: 0, unscheduledCount: 0,
    };
    service.find(response.from, response.to).subscribe(result => expect(result).toEqual(response));
    const request = http.expectOne(req => req.url === `${environment.apiUrl}/agenda`);
    expect(request.request.method).toBe("GET");
    expect(request.request.params.get("from")).toBe(response.from);
    expect(request.request.params.get("to")).toBe(response.to);
    request.flush(response);
    http.verify();
  });
});
