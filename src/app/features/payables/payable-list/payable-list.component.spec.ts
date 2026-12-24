import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { ActivatedRoute, convertToParamMap, provideRouter } from "@angular/router";
import { environment } from "@env/environment";
import { of } from "rxjs";
import { PayableListComponent } from "./payable-list.component";

describe("PayableListComponent", () => {
  it("loads overdue accounts when opened from the dashboard", () => {
    TestBed.configureTestingModule({
      imports: [PayableListComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({ overdue: "true" })) } },
      ],
    });
    const component = TestBed.createComponent(PayableListComponent).componentInstance;
    const http = TestBed.inject(HttpTestingController);
    component.ngOnInit();
    http.expectOne(r => r.url === `${environment.apiUrl}/suppliers`).flush({ content: [], number: 0, totalPages: 0 });
    http.expectOne(`${environment.apiUrl}/payables/summary`).flush({ overdueCount: 1 });
    const request = http.expectOne(r => r.url === `${environment.apiUrl}/payables`);
    expect(request.request.params.get("overdue")).toBe("true");
    request.flush({ content: [], totalElements: 0 });
    expect(component.form.controls.overdue.value).toBeTrue();
    http.verify();
  });
});
