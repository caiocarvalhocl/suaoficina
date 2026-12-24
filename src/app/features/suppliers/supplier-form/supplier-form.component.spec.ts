import { TestBed } from "@angular/core/testing";
import { provideRouter, Router, ActivatedRoute, convertToParamMap } from "@angular/router";
import { of } from "rxjs";
import { SupplierFormComponent } from "./supplier-form.component";
import { SupplierService } from "@core/services/supplier.service";

describe("SupplierFormComponent", () => {
  it("validates the form and saves valid data", async () => {
    const service = jasmine.createSpyObj<SupplierService>("SupplierService", ["create"]);
    service.create.and.returnValue(of({ name: "Test" }));
    await TestBed.configureTestingModule({
      imports: [SupplierFormComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}) } } },
        { provide: SupplierService, useValue: service },
      ],
    }).overrideComponent(SupplierFormComponent, { set: { template: "" } }).compileComponents();
    const component = TestBed.createComponent(SupplierFormComponent).componentInstance;
    component.onSubmit();
    expect(service.create).not.toHaveBeenCalled();
    component.form.controls.name.setValue("Test");
    component.form.controls.document.setValue("111.111.111-11");
    expect(component.form.controls.document.invalid).toBeTrue();
    component.form.controls.document.setValue("529.982.247-25");
    expect(component.form.controls.document.valid).toBeTrue();
    component.form.controls.email.setValue("invalid");
    expect(component.form.controls.email.invalid).toBeTrue();
    component.form.controls.email.setValue("supplier@example.com");
    expect(component.form.valid).toBeTrue();
    spyOn(TestBed.inject(Router), "navigate").and.resolveTo(true);
    component.onSubmit();
    expect(service.create).toHaveBeenCalledWith(jasmine.objectContaining({ name: "Test" }));
  });
});
