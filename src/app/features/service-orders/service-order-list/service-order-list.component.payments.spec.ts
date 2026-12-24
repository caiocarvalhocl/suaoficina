import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { of } from "rxjs";

import { ServiceOrderListComponent } from "./service-order-list.component";
import { ServiceOrder, ServiceOrderService } from "../../../core/services/service-order.service";
import { TableFilterComponent } from "@shared/components/table-filter/table-filter.component";
import { providePtBrLocale } from "../../../core/config/locale";
import { UserService } from "../../../core/services/user.service";
import { provideSignedInAs } from "@core/auth/permission.testing";

describe("ServiceOrderListComponent payment column and filter", () => {
  let fixture: ComponentFixture<ServiceOrderListComponent>;
  let serviceOrderService: jasmine.SpyObj<ServiceOrderService>;

  const order = (id: number, overrides: Partial<ServiceOrder> = {}): ServiceOrder => ({
    id,
    clientId: 1,
    clientName: `Cliente ${id}`,
    vehicleId: 1,
    status: "COMPLETED",
    totalAmount: 300,
    ...overrides,
  });

  const rows = (): HTMLTableRowElement[] =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll("tbody tr"));

  beforeEach(async () => {
    const userService = jasmine.createSpyObj<UserService>("UserService", ["findMechanics"]);
    userService.findMechanics.and.returnValue(of([]));
    serviceOrderService = jasmine.createSpyObj("ServiceOrderService", ["findAll", "changeStatus"]);
    serviceOrderService.findAll.and.returnValue(
      of({
        content: [
          order(1, { paymentStatus: "UNPAID", paidAmount: 0, remainingAmount: 300 }),
          order(2, { paymentStatus: "PARTIAL", paidAmount: 100, remainingAmount: 200 }),
          order(3, { paymentStatus: "PAID", paidAmount: 300, remainingAmount: 0 }),
          order(4, { status: "OPEN", paymentStatus: null }),
        ],
        totalElements: 4,
        totalPages: 1,
        size: 20,
        number: 0,
      }),
    );

    await TestBed.configureTestingModule({
      imports: [ServiceOrderListComponent],
      providers: [
        provideRouter([{ path: "service-orders", component: ServiceOrderListComponent }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        providePtBrLocale(),
        provideSignedInAs("ADMIN"),
        { provide: ServiceOrderService, useValue: serviceOrderService },
        { provide: UserService, useValue: userService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ServiceOrderListComponent);
    fixture.detectChanges();
  });

  it("has a payment column", () => {
    const headers = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll("th"),
    ).map((th) => th.textContent?.trim());

    expect(headers).toContain("Pagamento");
  });

  it("shows the payment status tag of a completed order", () => {
    const tags = rows().map((row) => row.querySelector(".td-payment .p-tag")?.textContent?.trim());

    expect(tags).toEqual(["Não paga", "Parcial", "Paga", undefined]);
  });

  it("shows what remains to pay on a partially paid order only", () => {
    const [unpaid, partial, paid] = rows().map((row) => row.querySelector(".td-payment")?.textContent);

    expect(partial).toContain("Restam");
    expect(partial).toContain("200,00");
    expect(unpaid).not.toContain("Restam");
    expect(paid).not.toContain("Restam");
  });

  it("shows a dash instead of a status for an order that is not completed", () => {
    expect(rows()[3].querySelector(".td-payment")?.textContent?.trim()).toBe("—");
  });

  it("offers the payment filter in the filter panel and sends it to the API", async () => {
    const filter = fixture.debugElement.children
      .flatMap((child) => child.queryAll((el) => el.componentInstance instanceof TableFilterComponent))
      .map((el) => el.componentInstance as TableFilterComponent<string, string>)[0];

    expect(filter.secondaryLabel).toBe("Pagamento");
    expect(filter.secondaryOptions.map((o) => o.label)).toEqual([
      "Todos os pagamentos",
      "Não pagas",
      "Parcialmente pagas",
      "Pagas",
    ]);

    serviceOrderService.findAll.calls.reset();
    filter.selectedSecondary = "UNPAID";
    filter.emitFilter();
    await new Promise((resolve) => setTimeout(resolve));

    expect(serviceOrderService.findAll).toHaveBeenCalledWith(
      jasmine.objectContaining({ paymentStatus: "UNPAID", status: null, page: 0 }),
    );
  });
});

describe("ServiceOrderListComponent payments for a mechanic", () => {
  it("hides the payment column, the tags and the payment filter", async () => {
    const userService = jasmine.createSpyObj<UserService>("UserService", ["findMechanics"]);
    userService.findMechanics.and.returnValue(of([]));
    const serviceOrderService = jasmine.createSpyObj<ServiceOrderService>("ServiceOrderService", [
      "findAll",
    ]);
    serviceOrderService.findAll.and.returnValue(
      of({
        content: [
          {
            id: 1,
            clientId: 1,
            clientName: "Cliente 1",
            vehicleId: 1,
            status: "COMPLETED",
            totalAmount: 300,
            paymentStatus: "PAID",
          },
        ],
        totalElements: 1,
        totalPages: 1,
        size: 20,
        number: 0,
      }),
    );
    await TestBed.configureTestingModule({
      imports: [ServiceOrderListComponent],
      providers: [
        provideRouter([{ path: "service-orders", component: ServiceOrderListComponent }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        providePtBrLocale(),
        provideSignedInAs("MECANICO", 3),
        { provide: ServiceOrderService, useValue: serviceOrderService },
        { provide: UserService, useValue: userService },
      ],
    }).compileComponents();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl("/service-orders?paymentStatus=PAID&status=COMPLETED&clientId=1", ServiceOrderListComponent);
    harness.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
    const view = harness.routeNativeElement as HTMLElement;

    const headers = Array.from(view.querySelectorAll("th")).map((th) => th.textContent?.trim());
    expect(headers).not.toContain("Pagamento");
    expect(view.querySelector(".td-payment")).toBeNull();
    expect(view.querySelector("#client-filter")).toBeNull();
    expect(view.querySelector("app-payment-status-tag")).toBeNull();
    expect(view.textContent).not.toContain("Todos os pagamentos");
    expect(serviceOrderService.findAll).toHaveBeenCalledWith(
      jasmine.objectContaining({ status: "COMPLETED", paymentStatus: null, clientId: null }),
    );
    const chips = Array.from(view.querySelectorAll(".chip-label")).map((chip) => chip.textContent?.trim());
    expect(chips).toEqual(["Status: Concluída"]);
  });
});
