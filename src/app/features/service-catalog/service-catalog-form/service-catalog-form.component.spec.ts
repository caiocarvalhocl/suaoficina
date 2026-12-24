import { TestBed } from "@angular/core/testing";
import { provideRouter, Router, ActivatedRoute, convertToParamMap } from "@angular/router";
import { of } from "rxjs";
import { ServiceCatalogFormComponent } from "./service-catalog-form.component";
import { ServiceCatalogService } from "@core/services/service-catalog.service";

describe("ServiceCatalogFormComponent", () => {
  it("validates the form and saves valid data", async () => {
    const service = jasmine.createSpyObj<ServiceCatalogService>("ServiceCatalogService", ["create"]);
    service.create.and.returnValue(of({ name: "Test", defaultPrice: 50 }));
    await TestBed.configureTestingModule({
      imports: [ServiceCatalogFormComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}) } } },
        { provide: ServiceCatalogService, useValue: service },
      ],
    }).overrideComponent(ServiceCatalogFormComponent, { set: { template: "" } }).compileComponents();
    const component = TestBed.createComponent(ServiceCatalogFormComponent).componentInstance;
    component.onSubmit();
    expect(service.create).not.toHaveBeenCalled();
    component.form.controls.name.setValue("Test");
    component.form.controls.defaultPrice.setValue(0);
    expect(component.form.controls.defaultPrice.invalid).toBeTrue();
    component.form.controls.defaultPrice.setValue(50);
    expect(component.form.valid).toBeTrue();
    spyOn(TestBed.inject(Router), "navigate").and.resolveTo(true);
    component.onSubmit();
    expect(service.create).toHaveBeenCalledWith(jasmine.objectContaining({ name: "Test" }));
  });
});
