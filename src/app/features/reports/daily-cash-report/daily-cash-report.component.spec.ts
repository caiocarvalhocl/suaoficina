import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { environment } from "@env/environment";
import { DailyCashReportComponent } from "./daily-cash-report.component";
import { ExportService } from "@core/services/export.service";

describe("DailyCashReportComponent", () => {
  it("hides outgoing payments and balance when omitted and excludes them from CSV", () => {
    TestBed.configureTestingModule({ imports: [DailyCashReportComponent], providers: [provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(DailyCashReportComponent);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(r => r.url.endsWith("/reports/daily-cash")).flush({
      date: "2026-12-23", totalReceived: 0, reversedTotal: 0, netReceived: 0, byMethod: [],
    });
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    expect(view.textContent).toContain("Nenhum movimento nesta data.");
    expect(view.textContent).not.toContain("Contas pagas");
    expect(view.textContent).not.toContain("Saldo");
    const exporter = spyOn(TestBed.inject(ExportService), "rows").and.callThrough();
    fixture.componentInstance.exportCsv();
    expect(exporter.calls.mostRecent().args[1]).not.toContain(jasmine.objectContaining({ type: "Saldo" }));
    http.verify();
  });

  it("requests today's cash and rejects future dates", () => {
    TestBed.configureTestingModule({ imports: [DailyCashReportComponent], providers: [provideHttpClient(), provideHttpClientTesting()] });
    const component = TestBed.createComponent(DailyCashReportComponent).componentInstance;
    const http = TestBed.inject(HttpTestingController);
    component.ngOnInit();
    const request = http.expectOne(r => r.url === `${environment.apiUrl}/reports/daily-cash`);
    expect(request.request.params.get("date")).toBe(component.today);
    request.flush({ balance: 15, salesTotal: 25 });
    expect(component.report()?.salesTotal).toBe(25);
    const exporter = spyOn(TestBed.inject(ExportService), "rows").and.callThrough();
    component.exportCsv();
    expect(exporter.calls.mostRecent().args[1]).toContain(jasmine.objectContaining({ type: "Vendas de balcão", total: 25 }));
    expect(component.report()?.balance).toBe(15);
    component.form.controls.date.setValue("9999-12-31");
    component.apply();
    expect(component.error()).toContain("futura");
    http.verify();
  });
});
