import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { Subject, of } from "rxjs";
import { FiscalReadiness, FiscalService } from "@core/services/fiscal.service";
import { FiscalReadinessComponent } from "./fiscal-readiness.component";

describe("FiscalReadinessComponent", () => {
  const pending: FiscalReadiness = {
    workshop: { ready: false, missing: ["IE"] },
    products: { total: 1, ready: 0, missing: [{ id: 1, name: "Produto", fields: ["NCM"] }] },
    clients: { total: 0, ready: 0, missing: [] },
  };

  it("loads, reports errors, retries and renders pending and ready registries", () => {
    const service = jasmine.createSpyObj<FiscalService>("FiscalService", ["readiness"]);
    const request = new Subject<FiscalReadiness>();
    service.readiness.and.returnValue(request);
    TestBed.configureTestingModule({ imports: [FiscalReadinessComponent], providers: [provideNoopAnimations(), provideRouter([]), { provide: FiscalService, useValue: service }] });
    const fixture = TestBed.createComponent(FiscalReadinessComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance.loading()).toBeTrue();
    request.error(new Error("failure"));
    fixture.detectChanges();
    expect(fixture.componentInstance.failed()).toBeTrue();
    service.readiness.and.returnValue(of(pending));
    fixture.componentInstance.load();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain("0 de 1 prontos");
    expect(fixture.nativeElement.textContent).toContain("NCM");
    service.readiness.and.returnValue(of({ ...pending, workshop: { ready: true, missing: [] }, products: { total: 1, ready: 1, missing: [] } }));
    fixture.componentInstance.load();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain("Todos os dados fiscais");
  });
});
