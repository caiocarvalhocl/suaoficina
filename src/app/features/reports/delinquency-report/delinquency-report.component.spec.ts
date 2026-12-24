import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { environment } from "@env/environment";
import { DelinquencyReportComponent } from "./delinquency-report.component";

describe("DelinquencyReportComponent", () => {
  it("keeps the applied filters on subsequent pages", () => {
    TestBed.configureTestingModule({ imports: [DelinquencyReportComponent], providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    const component = TestBed.createComponent(DelinquencyReportComponent).componentInstance;
    const http = TestBed.inject(HttpTestingController);
    const url = `${environment.apiUrl}/reports/delinquency`;
    component.form.setValue({ search: "Maria", minDaysOverdue: 15 });
    component.apply();
    http.expectOne(r => r.url === url).flush({ totalBalance: 300, clientCount: 1, content: [] });
    component.load({ first: 20, rows: 20 });
    const request = http.expectOne(r => r.url === url);
    expect(request.request.params.get("page")).toBe("1");
    expect(request.request.params.get("search")).toBe("Maria");
    expect(request.request.params.get("minDaysOverdue")).toBe("15");
    request.flush({ content: [] });
    http.verify();
    const row = {
      orderId: 9, clientId: 1, clientName: "Maria", clientPhone: "(11) 99999-9999",
      vehiclePlate: "ABC1234", totalAmount: 300, paidAmount: 100, balance: 200,
      completedAt: "2026-12-01T12:00", daysSinceCompletion: 15,
    };
    expect(decodeURIComponent(component.whatsapp(row) ?? "")).toContain("OS nº 9");
    expect(component.whatsapp({ ...row, clientPhone: "123" })).toBeNull();
  });
});
