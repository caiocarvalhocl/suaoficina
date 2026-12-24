import { PermissionService } from "@core/auth/permission.service";
import { signal } from "@angular/core";
import { UserRole } from "@core/services/auth.service";
import { WorkshopService } from "@core/services/workshop.service";
import { EMPTY_WORKSHOP } from "@core/config/workshop";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { Subject, of, throwError } from "rxjs";
import { MechanicReportComponent } from "./mechanic-report.component";
import { MechanicReport, ReportService } from "@core/services/report.service";
import { ExportService } from "@core/services/export.service";
import { PrintService } from "@core/services/print.service";

describe("MechanicReportComponent", () => {
  const totals = { completedOrders: 2, laborRevenue: null, partsRevenue: null, totalRevenue: null, averageCompletionHours: 2.5 };
  const report: MechanicReport = { from: "2026-12-01", to: "2026-12-02", totals, mechanics: [{ mechanicId: 1, mechanicName: "José", ...totals }] };
  const role = signal<UserRole>("MECANICO");
  let service: jasmine.SpyObj<ReportService>;

  beforeEach(() => {
    role.set("MECANICO");
    service = jasmine.createSpyObj("ReportService", ["mechanics"]);
    service.mechanics.and.returnValue(of(report));
    TestBed.configureTestingModule({ providers: [
      { provide: PermissionService, useValue: { role } },
      { provide: WorkshopService, useValue: { get: () => of(EMPTY_WORKSHOP) } },
      provideRouter([{ path: "reports/mechanics", component: MechanicReportComponent }]),
      { provide: ReportService, useValue: service },
    ] });
  });

  async function open() {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl("/reports/mechanics?startDate=2026-12-01&endDate=2026-12-02", MechanicReportComponent);
    harness.detectChanges();
    return { harness, component };
  }

  it("restores the period and conceals null revenue", async () => {
    const { harness, component } = await open();
    expect(service.mechanics).toHaveBeenCalledWith({ startDate: "2026-12-01", endDate: "2026-12-02" });
    expect(harness.routeNativeElement?.textContent).toContain("José");
    expect(harness.routeNativeElement?.textContent).not.toContain("Mão de obra");
    expect(component.duration(null)).toBe("—");
    expect(component.duration(2.5)).toBe("2 h 30 min");
    expect(component.duration(28)).toBe("1 d 4 h");
    expect(component.share(report.mechanics[0])).toBe(100);
    const exporter = spyOn(TestBed.inject(ExportService), "rows").and.returnValue(of({ count: 1, done: true, warning: "" }));
    harness.routeNativeElement?.querySelector<HTMLButtonElement>("app-export-button button")?.click();
    expect(exporter).toHaveBeenCalledWith("produtividade", report.mechanics, jasmine.any(Array));
    const printer = spyOn(TestBed.inject(PrintService), "print");
    harness.routeNativeElement?.querySelector<HTMLButtonElement>("button[aria-label='Imprimir / PDF']")?.click();
    expect(printer).toHaveBeenCalled();
  });

  it("shows commission only to administrators", async () => {
    role.set("ADMIN");
    service.mechanics.and.returnValue(of({ ...report, mechanics: [{ ...report.mechanics[0], commissionPercent: 12.5, commissionAmount: 25 }] }));
    const { harness, component } = await open();
    expect(harness.routeNativeElement?.textContent).toContain("Comissão (%)");
    expect(component.showCommission()).toBeTrue();
    const exporter = spyOn(TestBed.inject(ExportService), "rows").and.returnValue(of({ count: 1, done: true, warning: "" }));
    component.exportCsv();
    const columns = exporter.calls.mostRecent().args[2];
    expect(columns.map(column => column.header)).toContain("Comissão (%)");
    expect(columns.map(column => column.header)).toContain("Comissão (R$)");
    role.set("OPERADOR");
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).not.toContain("Comissão (%)");
    component.exportCsv();
    expect(exporter.calls.mostRecent().args[2].map(column => column.header)).not.toContain("Comissão (%)");
  });

  it("shows monetary columns when available", async () => {
    service.mechanics.and.returnValue(of({ ...report, totals: { ...totals, laborRevenue: 10, partsRevenue: 20, totalRevenue: 30 } }));
    const { component } = await open();
    expect(component.monetaryColumns().length).toBe(3);
    expect(component.revenueShare({ ...report.mechanics[0], totalRevenue: 15 })).toBe(50);
  });

  it("shows errors and retries", async () => {
    service.mechanics.and.returnValue(throwError(() => new Error("failure")));
    const { component } = await open();
    expect(component.errorMessage()).toBeTruthy();
    service.mechanics.and.returnValue(of(report));
    component.reload();
    expect(component.report()).toEqual(report);
  });
  it("shows loading then the empty state", async () => {
    const pending = new Subject<MechanicReport>();
    service.mechanics.and.returnValue(pending);
    const { harness, component } = await open();
    expect(component.loading()).toBeTrue();
    pending.next({ ...report, mechanics: [], totals: { ...totals, completedOrders: 0 } });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain("Nenhuma ordem");
    expect(component.loading()).toBeFalse();
    expect(component.share(report.mechanics[0])).toBe(0);
  });

  it("rejects an inverted period and restores a preset", async () => {
    const { harness, component } = await open();
    service.mechanics.calls.reset();
    component.form.setValue({ startDate: "2026-12-03", endDate: "2026-12-01" });
    component.apply();
    expect(component.showsStartAfterEnd()).toBeTrue();
    expect(service.mechanics).not.toHaveBeenCalled();
    component.selectPreset("today");
    await harness.fixture.whenStable();
    expect(service.mechanics).toHaveBeenCalled();
    expect(component.activePreset()).toBe("today");
  });
});
