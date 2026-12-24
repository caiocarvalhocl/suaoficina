import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { of, throwError } from "rxjs";
import { SupplierListComponent } from "./supplier-list.component";
import { SupplierService } from "@core/services/supplier.service";
import { provideSignedInAs } from "@core/auth/permission.testing";

describe("SupplierListComponent", () => {
  it("filters, toggles and handles load errors", async () => {
    const item = { id: 1, name: "Test", active: true };
    const service = jasmine.createSpyObj<SupplierService>("SupplierService", ["findAll", "toggleStatus"]);
    service.findAll.and.returnValue(of({ content: [item], number: 0, size: 20, totalElements: 1, totalPages: 1 }));
    service.toggleStatus.and.returnValue(of({ ...item, active: false }));
    await TestBed.configureTestingModule({
      imports: [SupplierListComponent],
      providers: [provideRouter([]), provideSignedInAs("OPERADOR"), { provide: SupplierService, useValue: service }],
    }).overrideComponent(SupplierListComponent, { set: { template: "" } }).compileComponents();
    const component = TestBed.createComponent(SupplierListComponent).componentInstance;
    component.ngOnInit();
    expect(component.items()).toEqual([item]);
    component.onFilter({ search: "Test", active: true });
    expect(service.findAll).toHaveBeenCalledWith(0, 20, "Test", true);
    component.toggleStatus(item);
    expect(service.toggleStatus).toHaveBeenCalledWith(1);
    service.findAll.and.returnValue(throwError(() => new Error("Unavailable")));
    component.load({ first: 0, rows: 20 });
    expect(component.failed()).toBeTrue();
    expect(component.loading()).toBeFalse();
  });
});
