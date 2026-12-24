import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { MessageService } from "primeng/api";
import { environment } from "@env/environment";
import { SaleFormComponent } from "./sale-form.component";

describe("SaleFormComponent", () => {
  let component: SaleFormComponent;
  let http: HttpTestingController;
  const product = { id: 1, name: "Filtro", salePrice: 25, stockQuantity: 2, active: true };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [SaleFormComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), MessageService],
    });
    component = TestBed.createComponent(SaleFormComponent).componentInstance;
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("limits stock and recalculates payments after a quantity or discount change", () => {
    component.addProduct(product);
    component.addProduct(product);
    component.addProduct(product);
    expect(component.items.length).toBe(1);
    expect(component.items.at(0).controls.quantity.value).toBe(2);
    component.fillRemaining(0);
    expect(component.canSubmit).toBeTrue();
    component.form.controls.discount.setValue(5);
    expect(component.differenceCents).toBe(-500);
    expect(component.canSubmit).toBeFalse();
    component.fillRemaining(0);
    expect(component.payments.at(0).controls.amount.value).toBe(45);
    expect(component.canSubmit).toBeTrue();
  });

  it("adds a scanned product and disallows inactive products", () => {
    component.addProduct({ ...product, active: false });
    expect(component.items.length).toBe(0);
    component.barcode.setValue("789");
    component.scan(new Event("keydown", { cancelable: true }));
    http.expectOne(`${environment.apiUrl}/products/barcode/789`).flush(product);
    expect(component.items.length).toBe(1);
    expect(component.barcode.value).toBe("");
  });

  it("limits payment lines to five", () => {
    for (let index = 0; index < 6; index++) component.addPayment();
    expect(component.payments.length).toBe(5);
    expect(component.canSubmit).toBeFalse();
  });

  it("reuses the key on retry and replaces it when the payload changes", () => {
    component.addProduct(product);
    component.fillRemaining(0);
    component.submit();
    component.submit();
    const first = http.expectOne(`${environment.apiUrl}/sales`);
    const key = first.request.headers.get("Idempotency-Key");
    expect(key).toBeTruthy();
    expect(first.request.body.items).toEqual([{ productId: 1, quantity: 1 }]);
    first.flush({ message: "Estoque insuficiente" }, { status: 400, statusText: "Bad Request" });
    expect(component.error()).toBe("Estoque insuficiente");
    component.submit();
    const retry = http.expectOne(`${environment.apiUrl}/sales`);
    expect(retry.request.headers.get("Idempotency-Key")).toBe(key);
    retry.flush({}, { status: 500, statusText: "Server Error" });
    component.form.controls.notes.setValue("Retirada");
    component.submit();
    const changed = http.expectOne(`${environment.apiUrl}/sales`);
    expect(changed.request.headers.get("Idempotency-Key")).not.toBe(key);
    changed.flush({}, { status: 500, statusText: "Server Error" });
  });
});
