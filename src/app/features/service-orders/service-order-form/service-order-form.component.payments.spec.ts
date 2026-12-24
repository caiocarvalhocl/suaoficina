import { ServiceCatalogService } from "@core/services/service-catalog.service";
import { of as lookupOf } from "rxjs";
import { FiscalDocumentService } from "@core/services/fiscal-document.service";
import { WorkshopService } from "@core/services/workshop.service";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { WritableSignal, signal } from "@angular/core";
import { ActivatedRoute, provideRouter } from "@angular/router";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { By } from "@angular/platform-browser";
import { InputNumber } from "primeng/inputnumber";
import { of, throwError } from "rxjs";
import { ServiceOrderFormComponent } from "./service-order-form.component";
import { ServiceOrder, ServiceOrderService } from "../../../core/services/service-order.service";
import { PaymentService } from "../../../core/services/payment.service";
import { ClientService } from "../../../core/services/client.service";
import { VehicleService } from "../../../core/services/vehicle.service";
import { ProductService } from "../../../core/services/product.service";
import { PrintService } from "../../../core/services/print.service";
import { AuthService, User } from "../../../core/services/auth.service";
import { UserService } from "../../../core/services/user.service";
import { providePtBrLocale } from "../../../core/config/locale";

const userWithRole = (role: User["role"]): User => ({
  id: 1,
  name: "Usuário",
  email: "usuario@suaoficina.example",
  role,
  canReversePayments: false,
  active: true,
});

describe("ServiceOrderFormComponent payments and cost sections", () => {
  let fixture: ComponentFixture<ServiceOrderFormComponent>;
  let serviceOrderService: jasmine.SpyObj<ServiceOrderService>;
  let paymentService: jasmine.SpyObj<PaymentService>;
  let currentUser: WritableSignal<User | null>;

  const order = (overrides: Partial<ServiceOrder> = {}): ServiceOrder => ({
    id: 1,
    clientId: 5,
    vehicleId: 10,
    status: "COMPLETED",
    totalAmount: 100,
    paymentStatus: "UNPAID",
    paidAmount: 0,
    remainingAmount: 100,
    costAmount: 40,
    marginAmount: 60,
    unknownCostItems: 0,
    items: [],
    ...overrides,
  });

  const render = async (
    value: ServiceOrder,
    role: User["role"] = "ADMIN",
  ): Promise<HTMLElement> => {
    currentUser.set(userWithRole(role));
    serviceOrderService.findById.and.returnValue(of(value));
    fixture = TestBed.createComponent(ServiceOrderFormComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  beforeEach(async () => {
    serviceOrderService = jasmine.createSpyObj("ServiceOrderService", ["findById", "findDecisions", "getQuoteLink", "createQuoteLink", "findCancellationRequests"]);
    serviceOrderService.getQuoteLink.and.returnValue(throwError(() => ({ status: 404 })));
    serviceOrderService.findDecisions.and.returnValue(of([]));
    serviceOrderService.findCancellationRequests.and.returnValue(of([]));
    paymentService = jasmine.createSpyObj("PaymentService", ["findByOrder", "listByOrder"]);
    paymentService.listByOrder.and.returnValue(of([]));
    paymentService.findByOrder.and.returnValue(of([]));
    currentUser = signal<User | null>(userWithRole("ADMIN"));
    const userService = jasmine.createSpyObj<UserService>("UserService", ["findMechanics"]);
    userService.findMechanics.and.returnValue(of([]));
    const clientService = jasmine.createSpyObj<ClientService>("ClientService", ["search", "findById"]);
    const vehicleService = jasmine.createSpyObj<VehicleService>("VehicleService", [
      "findByClient",
      "findById",
    ]);
    const productService = jasmine.createSpyObj<ProductService>("ProductService", [
      "search",
      "findByBarcode",
    ]);
    clientService.findById.and.returnValue(of({ id: 5, name: "Maria" }));
    vehicleService.findByClient.and.returnValue(of([]));
    vehicleService.findById.and.returnValue(of({ id: 10, clientId: 5, licensePlate: "ABC1D23", brand: "Honda", model: "CG" }));

    await TestBed.configureTestingModule({
      imports: [ServiceOrderFormComponent],
      providers: [
        { provide: ServiceCatalogService, useValue: { findAllActive: () => lookupOf([]) } },
        { provide: FiscalDocumentService, useValue: { listByOrder: () => of([]) } },
        { provide: WorkshopService, useValue: { get: () => of({ name: null }) } },
        provideRouter([]),
        provideNoopAnimations(),
        providePtBrLocale(),
        { provide: ServiceOrderService, useValue: serviceOrderService },
        { provide: PaymentService, useValue: paymentService },
        { provide: ClientService, useValue: clientService },
        { provide: VehicleService, useValue: vehicleService },
        { provide: ProductService, useValue: productService },
        { provide: AuthService, useValue: { currentUser } },
        { provide: UserService, useValue: userService },
        { provide: PrintService, useValue: jasmine.createSpyObj("PrintService", ["print"]) },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => "1" } } } },
      ],
    }).compileComponents();
  });

  it("shows the payments section for a completed order", async () => {
    const root = await render(order());
    expect(root.querySelector("app-order-fiscal-documents")).not.toBeNull();

    expect(root.querySelector("app-service-order-payments")).not.toBeNull();
    expect(paymentService.findByOrder).toHaveBeenCalledWith(1);
  });

  it("shows fiscal documents only for administrators of completed orders", async () => {
    const root = await render(order(), "OPERADOR");
    expect(root.querySelector("app-order-fiscal-documents")).toBeNull();
  });

  for (const status of ["QUOTE", "OPEN", "IN_PROGRESS", "WAITING_PARTS", "CANCELLED", "REJECTED"] as const) {
    it(`does not show the payments section for a ${status} order`, async () => {
      const root = await render(order({ status, paymentStatus: null, remainingAmount: null }));

      expect(root.querySelector("app-service-order-payments")).toBeNull();
      expect(paymentService.findByOrder).not.toHaveBeenCalled();
    });
  }

  for (const status of ["OPEN", "IN_PROGRESS", "WAITING_PARTS"] as const) {
    it(`shows advances for an approved ${status} order`, async () => {
      const root = await render(order({ status, approvedAt: "2026-12-01T12:00:00" }));
      expect(root.querySelector("app-service-order-payments")).not.toBeNull();
      expect(root.textContent).toContain("Registrar sinal");
    });
  }

  it("shows the register button to an operator on a completed order", async () => {
    const root = await render(order(), "OPERADOR");

    expect(root.textContent).toContain("Registrar pagamento");
  });

  it("hides the whole payments section from a mechanic", async () => {
    const root = await render(order({ clientName: "Maria" }), "MECANICO");
    expect((root.querySelector("#client") as HTMLInputElement).value).toContain("Maria");
    expect(TestBed.inject(ClientService).findById).not.toHaveBeenCalled();
    expect(TestBed.inject(VehicleService).findByClient).not.toHaveBeenCalled();
    expect(root.querySelector('a[href^="/clients"]')).toBeNull();

    expect(root.querySelector("app-service-order-payments")).toBeNull();
    expect(root.textContent).not.toContain("Registrar pagamento");
    expect(paymentService.findByOrder).not.toHaveBeenCalled();
  });

  it("locks only catalog part prices for a mechanic", async () => {
    await render(order({ status: "OPEN", responsibleId: 1 }), "MECANICO");
    const component = fixture.componentInstance;
    component.openItemDialog();
    fixture.detectChanges();
    const price = (): InputNumber => fixture.debugElement.query(By.css("#itemPrice")).componentInstance;
    expect(price().readonly).toBeFalse();
    component.newItem.type = "PART";
    component.onItemTypeChange();
    fixture.detectChanges();
    expect(price().readonly).toBeFalse();
    component.onProductSelect({ value: { id: 1, name: "Filtro", salePrice: 25, stockQuantity: 10 } });
    fixture.detectChanges();
    expect(price().readonly).toBeTrue();
    expect(component.newItem.unitPrice).toBe(25);
    component.onProductChange(null);
    fixture.detectChanges();
    expect(price().readonly).toBeFalse();
    component.newItem.type = "SERVICE";
    component.onItemTypeChange();
    fixture.detectChanges();
    expect(price().readonly).toBeFalse();
  });

  it("shows the cost and margin section to an admin", async () => {
    const root = await render(order({ status: "OPEN" }));

    expect(root.querySelector("app-service-order-cost section")).not.toBeNull();
    expect(root.textContent).toContain("Custo e margem");
  });

  for (const role of ["OPERADOR", "MECANICO"] as const) {
    it(`does not show the cost and margin section to ${role}`, async () => {
      const root = await render(order({ costAmount: null, marginAmount: null }), role);

      expect(root.querySelector("app-service-order-cost section")).toBeNull();
      expect(root.textContent).not.toContain("Custo e margem");
    });
  }
});
