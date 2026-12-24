import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { environment } from "@env/environment";
import { ReceiptsReportComponent } from "./receipts-report.component";
import { ExportService } from "@core/services/export.service";

describe("ReceiptsReportComponent", () => {
  it("loads the selected period and refuses an inverted period", () => {
    TestBed.configureTestingModule({ imports: [ReceiptsReportComponent], providers: [provideHttpClient(), provideHttpClientTesting()] });
    const component = TestBed.createComponent(ReceiptsReportComponent).componentInstance;
    const http = TestBed.inject(HttpTestingController);
    component.form.setValue({ startDate: "2026-12-01", endDate: "2026-12-20" });
    component.apply();
    const request = http.expectOne(r => r.url === `${environment.apiUrl}/reports/receipts`);
    expect(request.request.params.get("endDate")).toBe("2026-12-20");
    request.flush({ paymentCount: 2, byMethod: [], salesTotal: 0 });
    expect(component.report()?.salesTotal).toBe(0);
    const exporter = spyOn(TestBed.inject(ExportService), "rows").and.callThrough();
    component.exportCsv();
    expect(exporter.calls.mostRecent().args[1]).toContain(jasmine.objectContaining({ label: "Vendas de balcão", total: 0 }));
    expect(component.report()?.paymentCount).toBe(2);
    component.form.controls.startDate.setValue("2026-12-21");
    component.apply();
    expect(component.error()).toContain("posterior");
    expect(component.report()).toBeNull();
    http.verify();
  });
});
