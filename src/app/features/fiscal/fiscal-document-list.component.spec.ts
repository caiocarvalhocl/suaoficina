import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { of, throwError } from "rxjs";
import { FiscalDocumentService } from "@core/services/fiscal-document.service";
import { ExportService } from "@core/services/export.service";
import { FiscalDocumentListComponent } from "./fiscal-document-list.component";

describe("FiscalDocumentListComponent", () => {
  let service: jasmine.SpyObj<FiscalDocumentService>;

  beforeEach(() => {
    service = jasmine.createSpyObj("FiscalDocumentService", ["list", "downloadXml"]);
    service.list.and.returnValue(of({ content: [], totalElements: 0, totalPages: 0, size: 20, number: 0 }));
    TestBed.configureTestingModule({ providers: [
      provideRouter([{ path: "fiscal/documents", component: FiscalDocumentListComponent }]),
      provideNoopAnimations(),
      { provide: FiscalDocumentService, useValue: service },
    ] });
  });

  it("restores filters and sort and exports the filtered list", async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl("/fiscal/documents?type=NFE&status=AUTHORIZED_SIMULATED&from=2026-01-01&sort=total,asc", FiscalDocumentListComponent);
    expect(component.chips().length).toBe(3);
    expect(service.list).toHaveBeenCalledWith(jasmine.objectContaining({ type: "NFE", from: "2026-01-01", sort: { field: "total", direction: "asc" } }));
    const exporter = spyOn(TestBed.inject(ExportService), "export").and.returnValue(of({ count: 0, done: true, warning: "" }));
    component.exportCsv().subscribe();
    exporter.calls.mostRecent().args[1](0, 100).subscribe();
    expect(service.list).toHaveBeenCalledWith(jasmine.objectContaining({ type: "NFE", size: 100 }));
  });

  it("links invoices to their corresponding sales or orders", async () => {
    const row = { id: 1, type: "NFE" as const, status: "AUTHORIZED_SIMULATED" as const, series: 1, number: 1, accessKey: null, issuedAt: "2026-12-23", total: 10, clientName: "Cliente" };
    service.list.and.returnValue(of({ content: [{ ...row, orderId: 4, orderNumber: 4 }, { ...row, id: 2, saleId: 6, orderId: null }], totalElements: 2, totalPages: 1, size: 20, number: 0 }));
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl("/fiscal/documents", FiscalDocumentListComponent);
    expect(harness.routeNativeElement?.querySelector('a[href="/service-orders/4"]')?.textContent).toContain("OS #4");
    expect(harness.routeNativeElement?.querySelector('a[href="/sales/6"]')?.textContent).toContain("Venda #6");
  });

  it("displays a loading failure", async () => {
    service.list.and.returnValue(throwError(() => new Error()));
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl("/fiscal/documents", FiscalDocumentListComponent);
    expect(component.error()).toBeTrue();
    expect(component.loading()).toBeFalse();
  });

  it("updates period and clears its chip", async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl("/fiscal/documents", FiscalDocumentListComponent);
    component.selectPeriod({ from: "2026-01-01", to: "2026-01-31" });
    await harness.fixture.whenStable();
    expect(component.filters().from).toBe("2026-01-01");
    component.removeChip(component.chips()[0]);
    await harness.fixture.whenStable();
    expect(component.filters().from).toBeNull();
  });
});

