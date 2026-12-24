import { TestBed, fakeAsync, tick } from "@angular/core/testing";
import { FormControl } from "@angular/forms";
import { of } from "rxjs";
import { FiscalService } from "@core/services/fiscal.service";
import { MunicipalityLookupComponent } from "./municipality-lookup.component";

describe("MunicipalityLookupComponent", () => {
  it("searches by state, selects and clears the municipality", fakeAsync(() => {
    const municipality = { code: "4314902", name: "Porto Alegre", state: "RS" };
    const service = jasmine.createSpyObj<FiscalService>("FiscalService", ["municipalities"]);
    service.municipalities.and.returnValue(of([municipality]));
    TestBed.configureTestingModule({ imports: [MunicipalityLookupComponent], providers: [{ provide: FiscalService, useValue: service }] });
    const fixture = TestBed.createComponent(MunicipalityLookupComponent);
    const component = fixture.componentInstance;
    component.state = new FormControl("RS");
    component.city = new FormControl("");
    component.code = new FormControl<string | null>(null);
    component.ngOnInit();
    component.lookup.search("porto");
    tick(300);
    expect(service.municipalities).toHaveBeenCalledWith("RS", "porto");
    expect(component.lookup.suggestions()).toEqual([municipality]);
    component.select({ originalEvent: new Event("click"), value: municipality });
    expect(component.code.value).toBe("4314902");
    expect(component.city.value).toBe("Porto Alegre");
    expect(component.selection.value).toEqual(municipality);
    component.state.setValue("SP");
    component.select({ originalEvent: new Event("click"), value: municipality });
    expect(component.selection.value).toBeNull();
    component.clear();
    expect(component.code.value).toBeNull();
    expect(component.city.value).toBe("");
    component.state.setValue(null);
    component.lookup.search("porto");
    tick(300);
    expect(component.lookup.suggestions()).toEqual([]);
    fixture.destroy();
  }));
});
