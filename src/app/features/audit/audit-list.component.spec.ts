import { ExportService } from "@core/services/export.service";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { of, throwError } from "rxjs";
import { AuditService } from "@core/services/audit.service";
import { UserService } from "@core/services/user.service";
import { AuditListComponent } from "./audit-list.component";

describe("AuditListComponent", () => {
  let audit: jasmine.SpyObj<AuditService>;

  beforeEach(() => {
    audit = jasmine.createSpyObj("AuditService", ["list", "types"]);
    audit.types.and.returnValue(of(["LOGIN_SUCCESS"]));
    audit.list.and.returnValue(of({ content: [], totalElements: 0, totalPages: 0, size: 20, number: 0 }));
    TestBed.configureTestingModule({ providers: [
      provideRouter([{ path: "audit", component: AuditListComponent }]),
      provideNoopAnimations(),
      { provide: AuditService, useValue: audit },
      { provide: UserService, useValue: jasmine.createSpyObj("UserService", ["findAll", "findById"]) },
    ] });
  });

  it("restores event and date filters from the URL", async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl("/audit?event=LOGIN_SUCCESS&from=2026-12-01", AuditListComponent);
    expect(audit.list).toHaveBeenCalledWith(jasmine.objectContaining({ event: "LOGIN_SUCCESS", from: "2026-12-01" }));
    expect(component.options()).toContain({ label: "Login realizado", value: "LOGIN_SUCCESS" });
    expect(component.chips().length).toBe(2);
  });

  it("shows an error when listing fails", async () => {
    audit.list.and.returnValue(throwError(() => new Error("failure")));
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl("/audit", AuditListComponent);
    expect(component.error()).toBeTrue();
    expect(component.loading()).toBeFalse();
  });
  it("exports the active event filter", async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl("/audit?event=LOGIN_SUCCESS", AuditListComponent);
    const exporter = spyOn(TestBed.inject(ExportService), "export").and.returnValue(of({ count: 0, done: true, warning: "" }));
    harness.routeNativeElement?.querySelector<HTMLButtonElement>("app-export-button button")?.click();
    expect(exporter).toHaveBeenCalled();
    exporter.calls.mostRecent().args[1](0, 100).subscribe();
    expect(audit.list).toHaveBeenCalledWith(jasmine.objectContaining({ event: "LOGIN_SUCCESS", page: 0, size: 100 }));
  });
});
