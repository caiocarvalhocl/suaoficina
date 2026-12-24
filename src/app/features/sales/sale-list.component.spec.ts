import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { environment } from "@env/environment";
import { SaleListComponent } from "./sale-list.component";

describe("SaleListComponent", () => {
  it("preserves filters across pages and resets pagination on applying new filters", () => {
    TestBed.configureTestingModule({
      imports: [SaleListComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    const component = TestBed.createComponent(SaleListComponent).componentInstance;
    const http = TestBed.inject(HttpTestingController);
    const url = `${environment.apiUrl}/sales`;
    component.form.controls.status.setValue("CANCELLED");
    component.form.controls.search.setValue("Filtro");
    component.apply();
    const filtered = http.expectOne(req => req.url === url);
    expect(filtered.request.params.get("status")).toBe("CANCELLED");
    expect(filtered.request.params.get("search")).toBe("Filtro");
    filtered.flush({ content: [], totalElements: 40 });
    component.load({ first: 20, rows: 20 });
    const second = http.expectOne(req => req.url === url);
    expect(second.request.params.get("page")).toBe("1");
    expect(second.request.params.get("status")).toBe("CANCELLED");
    second.flush({ content: [], totalElements: 40 });
    component.form.controls.search.setValue("Óleo");
    component.apply();
    const reset = http.expectOne(req => req.url === url);
    expect(reset.request.params.get("page")).toBe("0");
    expect(reset.request.params.get("search")).toBe("Óleo");
    reset.flush({ content: [], totalElements: 0 });
    http.verify();
  });
});
