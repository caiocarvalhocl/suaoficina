import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { provideRouter } from "@angular/router";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { ConfirmationService, MessageService } from "primeng/api";
import { of } from "rxjs";
import { ServiceOrderListComponent } from "./service-order-list.component";
import { ServiceOrder, ServiceOrderService } from "../../../core/services/service-order.service";
import { UserService } from "../../../core/services/user.service";
import { UserRole } from "../../../core/services/auth.service";
import { provideSignedInAs } from "@core/auth/permission.testing";
import { Page } from "@shared/types/Page";

describe("ServiceOrderListComponent by role", () => {
  const orders: ServiceOrder[] = [
    {
      id: 1,
      clientId: 1,
      clientName: "Maria",
      vehicleId: 1,
      vehiclePlate: "ABC1D23",
      vehicleModel: "Honda CG 160",
      status: "IN_PROGRESS",
      responsibleId: 3,
      responsibleName: "Marcos",
      cancellationRequestPending: true,
      cancellationRequestReason: "Cliente desistiu",
      totalAmount: 120,
      createdAt: "2026-01-10T10:00:00",
    },
    {
      id: 2,
      clientId: 1,
      clientName: "João",
      vehicleId: 2,
      vehiclePlate: "XYZ9K88",
      vehicleModel: "Yamaha Fazer",
      status: "COMPLETED",
      responsibleId: null,
      responsibleName: null,
      totalAmount: 80,
      createdAt: "2026-01-09T10:00:00",
    },
  ];
  const page: Page<ServiceOrder> = {
    content: orders,
    totalElements: 2,
    totalPages: 1,
    size: 20,
    number: 0,
  };

  let fixture: ComponentFixture<ServiceOrderListComponent>;

  const render = async (role: UserRole): Promise<HTMLElement> => {
    const serviceOrderService = jasmine.createSpyObj<ServiceOrderService>("ServiceOrderService", [
      "findAll",
    ]);
    serviceOrderService.findAll.and.returnValue(of(page));
    const userService = jasmine.createSpyObj<UserService>("UserService", ["findMechanics"]);
    userService.findMechanics.and.returnValue(of([{ id: 3, name: "Marcos" }]));
    await TestBed.configureTestingModule({
      imports: [ServiceOrderListComponent],
      providers: [
        provideSignedInAs(role, 3),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        MessageService,
        ConfirmationService,
        { provide: ServiceOrderService, useValue: serviceOrderService },
        { provide: UserService, useValue: userService },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ServiceOrderListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  const rows = (view: HTMLElement): HTMLElement[] =>
    Array.from(view.querySelectorAll<HTMLElement>("tbody tr"));

  it("shows who is responsible for each order", async () => {
    const view = await render("OPERADOR");
    expect(view.querySelector("thead")?.textContent).toContain("Responsável");
    expect(rows(view)[0].textContent).toContain("Marcos");
    expect(rows(view)[1].textContent).toContain("—");
  });

  it("offers the responsible filter", async () => {
    const view = await render("OPERADOR");
    expect(view.querySelector("p-dropdown")).not.toBeNull();
    expect(view.textContent).toContain("Todos os responsáveis");
  });

  it("flags only the orders with a pending cancellation request", async () => {
    const view = await render("OPERADOR");
    const flagged = rows(view)[0].querySelector('[title="Cliente desistiu"]');
    expect(flagged?.textContent).toContain("Cancelamento solicitado");
    expect(rows(view)[1].textContent).not.toContain("Cancelamento solicitado");
  });

  it("offers the cancellation request filter", async () => {
    const view = await render("OPERADOR");
    expect(view.querySelectorAll("p-dropdown").length).toBe(4);
    expect(view.textContent).toContain("Todas as solicitações");
  });

  it("offers a new order and the cancellation to an operator", async () => {
    const view = await render("OPERADOR");
    expect(view.querySelector('a[href="/service-orders/new"]')).not.toBeNull();
    expect(rows(view)[0].querySelector("app-table-actions button")).not.toBeNull();
    expect(rows(view)[1].querySelector("app-table-actions button")).toBeNull();
    expect(rows(view)[0].querySelector('a[aria-label="Ver / Editar"]')).not.toBeNull();
  });

  it("lets a mechanic only open the orders", async () => {
    const view = await render("MECANICO");
    expect(rows(view).length).toBe(2);
    expect(view.querySelector("#client-filter")).toBeNull();
    expect(view.querySelector(".td-payment")).toBeNull();
    expect(view.querySelector('a[href="/service-orders/new"]')).toBeNull();
    expect(view.querySelector("tbody app-table-actions button")).toBeNull();
    expect(rows(view)[0].querySelector('a[aria-label="Ver"]')).not.toBeNull();
  });
});
