import { ServiceCatalogService } from "@core/services/service-catalog.service";
import { of as lookupOf } from "rxjs";
import { FiscalDocumentService } from "@core/services/fiscal-document.service";
import { WorkshopService } from "@core/services/workshop.service";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ActivatedRoute, provideRouter } from "@angular/router";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { signal } from "@angular/core";
import { of, throwError } from "rxjs";
import { ServiceOrderFormComponent } from "./service-order-form.component";
import { ServiceOrder, ServiceOrderService } from "../../../core/services/service-order.service";
import { ClientService } from "../../../core/services/client.service";
import { VehicleService } from "../../../core/services/vehicle.service";
import { ProductService } from "../../../core/services/product.service";
import { PrintService } from "../../../core/services/print.service";
import { AuthService } from "../../../core/services/auth.service";
import { UserService } from "../../../core/services/user.service";

describe("ServiceOrderFormComponent pt-BR rendering", () => {
  let fixture: ComponentFixture<ServiceOrderFormComponent>;

  const order: ServiceOrder = {
    id: 7,
    clientId: 5,
    vehicleId: 10,
    status: "OPEN",
    entryMileage: 15000,
    servicesAmount: 1000,
    partsAmount: 1500.5,
    discountAmount: 250.25,
    totalAmount: 2250.25,
    items: [
      {
        id: 1,
        type: "SERVICE",
        description: "Revisão completa",
        quantity: 1,
        unitPrice: 1000,
        totalPrice: 1000,
      },
      {
        id: 2,
        type: "PART",
        description: "Pneu traseiro",
        quantity: 1200,
        unitPrice: 1.25,
        totalPrice: 1500,
      },
    ],
  };

  beforeEach(async () => {
    const serviceOrderService = jasmine.createSpyObj<ServiceOrderService>("ServiceOrderService", [
      "findById",
      "findDecisions", "getQuoteLink", "createQuoteLink",
      "findCancellationRequests",
    ]);
    const clientService = jasmine.createSpyObj<ClientService>("ClientService", [
      "search",
      "findById",
    ]);
    const vehicleService = jasmine.createSpyObj<VehicleService>("VehicleService", [
      "findByClient",
      "findById",
    ]);
    const productService = jasmine.createSpyObj<ProductService>("ProductService", [
      "search",
      "findByBarcode",
    ]);
    serviceOrderService.findById.and.returnValue(of(order));
    serviceOrderService.getQuoteLink.and.returnValue(throwError(() => ({ status: 404 })));
    serviceOrderService.findDecisions.and.returnValue(of([]));
    serviceOrderService.findCancellationRequests.and.returnValue(of([]));
    clientService.findById.and.returnValue(of({ id: 5, name: "Carlos Almeida" } as any));
    vehicleService.findByClient.and.returnValue(of([]));
    vehicleService.findById.and.returnValue(of({ id: 10, licensePlate: "ABC1D23" } as any));

    await TestBed.configureTestingModule({
      imports: [ServiceOrderFormComponent],
      providers: [
        { provide: ServiceCatalogService, useValue: { findAllActive: () => lookupOf([]) } },
        { provide: FiscalDocumentService, useValue: { listByOrder: () => of([]) } },
        { provide: WorkshopService, useValue: { get: () => of({ name: null }) } },
        provideRouter([]),
        provideNoopAnimations(),
        { provide: ServiceOrderService, useValue: serviceOrderService },
        { provide: ClientService, useValue: clientService },
        { provide: VehicleService, useValue: vehicleService },
        { provide: ProductService, useValue: productService },
        { provide: AuthService, useValue: { currentUser: signal(null) } },
        { provide: UserService, useValue: jasmine.createSpyObj("UserService", ["findMechanics"]) },
        { provide: PrintService, useValue: jasmine.createSpyObj("PrintService", ["print"]) },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => "7" } } } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ServiceOrderFormComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  const tableText = (): string =>
    (fixture.nativeElement.querySelector("p-table") as HTMLElement).textContent ?? "";

  it("renders item prices and quantities in Brazilian format", () => {
    const text = tableText();
    expect(text).toContain("R$\u00a01.000,00");
    expect(text).toContain("R$\u00a01,25");
    expect(text).toContain("1.200");
    expect(text).toContain("R$\u00a01.500,00");
  });

  it("renders subtotal, discount and total in Brazilian format", () => {
    const text = tableText();
    expect(text).toContain("Subtotal:");
    expect(text).toContain("R$\u00a02.500,50");
    expect(text).toContain("-R$\u00a0250,25");
    expect(text).toContain("R$\u00a02.250,25");
    expect(text).not.toContain("2,250.25");
  });

  it("shows the entry mileage with thousands separator in the input", () => {
    const input = fixture.nativeElement.querySelector("input#entryMileage") as HTMLInputElement;
    expect(input.value).toBe("15.000 km");
  });
});
