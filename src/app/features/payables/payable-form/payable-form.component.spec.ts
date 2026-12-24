import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { ActivatedRoute, convertToParamMap, provideRouter } from "@angular/router";
import { environment } from "@env/environment";
import { Payable } from "@core/services/payable.service";
import { PayableFormComponent } from "./payable-form.component";

describe("PayableFormComponent", () => {
  const account: Payable = {
    id: 7, description: "Aluguel", amount: 250, supplierId: null, dueDate: "2026-12-20",
    notes: "", invoiceNumber: "", status: "OPEN", overdue: false, paidAt: null,
    paidAmount: null, paymentMethod: null, cancellationReason: null, userId: 1,
    createdAt: "2026-12-01T10:00", updatedAt: "2026-12-01T10:00",
  };
  let component: PayableFormComponent;
  let http: HttpTestingController;
  const url = `${environment.apiUrl}/payables/7`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [PayableFormComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: "7" }) } } },
      ],
    });
    component = TestBed.createComponent(PayableFormComponent).componentInstance;
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("defaults the payment amount and rejects future payments", () => {
    component.load();
    http.expectOne(url).flush(account);
    component.openPayment();
    expect(component.payment.controls.paidAmount.value).toBe(250);
    component.payment.controls.paidAt.setValue("9999-12-31T12:00");
    component.pay();
    expect(component.dialogError()).toContain("futura");
    http.expectNone(url + "/pay");
  });

  it("disables editing when the account was paid", () => {
    component.load();
    http.expectOne(url).flush({ ...account, status: "PAID" });
    expect(component.form.disabled).toBeTrue();
    component.save();
    http.expectNone(url);
  });
});
