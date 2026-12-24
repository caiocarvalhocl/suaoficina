import { ServiceCatalogService } from "@core/services/service-catalog.service";
import { of as lookupOf } from "rxjs";
import { FiscalDocumentService } from "@core/services/fiscal-document.service";
import { WorkshopService } from "@core/services/workshop.service";
import { EMPTY_WORKSHOP, WorkshopSettings } from "@core/config/workshop";
import { ComponentFixture, TestBed, fakeAsync, tick } from "@angular/core/testing";
import { NO_ERRORS_SCHEMA, WritableSignal, signal } from "@angular/core";
import { By } from "@angular/platform-browser";
import { AutoComplete } from "primeng/autocomplete";
import { Subject, of, throwError } from "rxjs";
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from "@angular/router";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { ConfirmationService, MessageService } from "primeng/api";

import { ServiceOrderFormComponent } from "./service-order-form.component";
import { ServiceOrder, ServiceOrderService } from "../../../core/services/service-order.service";
import { ClientService } from "../../../core/services/client.service";
import { VehicleService } from "../../../core/services/vehicle.service";
import { ProductService } from "../../../core/services/product.service";
import { PrintService } from "../../../core/services/print.service";
import { PaymentService } from "../../../core/services/payment.service";
import { AuthService, User } from "../../../core/services/auth.service";
import { Mechanic, UserService } from "../../../core/services/user.service";

const userWithRole = (role: User["role"]): User => ({
  id: 1,
  name: "Usuário",
  email: "usuario@suaoficina.example",
  role,
  canReversePayments: false,
  active: true,
});

const MECHANICS: Mechanic[] = [
  { id: 3, name: "Marcos" },
  { id: 4, name: "Nilton" },
];

const userServiceStub = (): jasmine.SpyObj<UserService> => {
  const stub = jasmine.createSpyObj<UserService>("UserService", ["findMechanics"]);
  stub.findMechanics.and.returnValue(of(MECHANICS));
  return stub;
};
const paymentServiceStub = () => ({ findByOrder: () => of([]), listByOrder: () => of([]) });

const authServiceFor = (currentUser: WritableSignal<User | null>) => ({ currentUser });

describe("ServiceOrderFormComponent", () => {
  let component: ServiceOrderFormComponent;
  let fixture: ComponentFixture<ServiceOrderFormComponent>;
  let serviceOrderService: jasmine.SpyObj<ServiceOrderService>;
  let clientService: jasmine.SpyObj<ClientService>;
  let vehicleService: jasmine.SpyObj<VehicleService>;
  let productService: jasmine.SpyObj<ProductService>;
  let messageService: jasmine.SpyObj<MessageService>;
  let confirmationService: jasmine.SpyObj<ConfirmationService>;
  let router: jasmine.SpyObj<Router>;
  let printService: jasmine.SpyObj<PrintService>;
  let currentUser: WritableSignal<User | null>;
  let userService: jasmine.SpyObj<UserService>;

  const mockVehicles = [
    { id: 10, clientId: 5, licensePlate: "ABC-1234", brand: "Honda", model: "CG 160" },
    { id: 11, clientId: 5, licensePlate: "XYZ-9876", brand: "Yamaha", model: "Factor" },
  ] as any[];

  function setup(paramMap: any = { get: () => null }) {
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: { snapshot: { paramMap } },
    });
    fixture = TestBed.createComponent(ServiceOrderFormComponent);
    component = fixture.componentInstance;
  }

  beforeEach(async () => {
    serviceOrderService = jasmine.createSpyObj("ServiceOrderService", [
      "findById", "create", "update", "addItem", "removeItem", "changeStatus",
      "approve", "reject", "findDecisions", "getQuoteLink", "createQuoteLink",
    ]);
    serviceOrderService.getQuoteLink.and.returnValue(throwError(() => ({ status: 404 })));
    serviceOrderService.findDecisions.and.returnValue(of([]));
    currentUser = signal<User | null>(userWithRole("ADMIN"));
    userService = userServiceStub();
    clientService = jasmine.createSpyObj("ClientService", ["search", "findById"]);
    vehicleService = jasmine.createSpyObj("VehicleService", ["findByClient", "findById"]);
    productService = jasmine.createSpyObj("ProductService", ["search", "findByBarcode"]);
    messageService = jasmine.createSpyObj("MessageService", ["add"]);
    confirmationService = jasmine.createSpyObj("ConfirmationService", ["confirm"]);
    router = jasmine.createSpyObj("Router", ["navigate"]);
    printService = jasmine.createSpyObj("PrintService", ["print"]);

    clientService.search.and.returnValue(of([]));
    productService.search.and.returnValue(of([]));
    vehicleService.findByClient.and.returnValue(of([]));

    await TestBed.configureTestingModule({
      imports: [ServiceOrderFormComponent],
      providers: [
        { provide: ServiceCatalogService, useValue: { findAllActive: () => lookupOf([]) } },
        { provide: FiscalDocumentService, useValue: { listByOrder: () => of([]) } },
        { provide: WorkshopService, useValue: { get: () => of({ name: null }) } },
        { provide: ServiceOrderService, useValue: serviceOrderService },
        { provide: ClientService, useValue: clientService },
        { provide: VehicleService, useValue: vehicleService },
        { provide: ProductService, useValue: productService },
        { provide: MessageService, useValue: messageService },
        { provide: ConfirmationService, useValue: confirmationService },
        { provide: Router, useValue: router },
        { provide: PrintService, useValue: printService },
        { provide: AuthService, useValue: authServiceFor(currentUser) },
        { provide: UserService, useValue: userService },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => null } } } },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    })
      .overrideComponent(ServiceOrderFormComponent, {
        set: { providers: [], template: "<div></div>" },
      })
      .compileComponents();
  });

  for (const id of ["0", "-1", "1.2", "abc", "1e2", "9007199254740992"]) {
    it("rejects invalid order ID " + id, () => {
      setup(convertToParamMap({ id }));
      component.ngOnInit();
      expect(serviceOrderService.findById).not.toHaveBeenCalled();
      expect(userService.findMechanics).not.toHaveBeenCalled();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ detail: "OS não encontrada" }));
      expect(router.navigate).toHaveBeenCalledWith(["/service-orders"]);
    });
  }

  describe("create mode", () => {
    beforeEach(() => setup());

    it("should create", () => {
      expect(component).toBeTruthy();
    });
    it("copies catalog data and removes its link when changing item type", () => {
      component.serviceCatalog.set([{ id: 7, name: "Review", description: "Check brakes", defaultPrice: 120 }]);
      component.openItemDialog();
      component.selectCatalogItem(7);
      expect(component.newItem.serviceCatalogId).toBe(7);
      expect(component.newItem.description).toBe("Check brakes");
      expect(component.newItem.unitPrice).toBe(120);
      component.selectCatalogItem(null);
      expect(component.newItem.serviceCatalogId).toBeUndefined();
      component.selectCatalogItem(7);
      component.newItem.type = "PART";
      component.onItemTypeChange();
      expect(component.newItem.serviceCatalogId).toBeUndefined();
    });


    it("should not be editing and should be editable", () => {
      component.ngOnInit();
      expect(component.isEditing()).toBeFalse();
      expect(component.isEditable).toBeTrue();
    });

    it("should not preload clients or products on init", () => {
      component.ngOnInit();
      expect(clientService.search).not.toHaveBeenCalled();
      expect(productService.search).not.toHaveBeenCalled();
    });

    it("should search clients through the API after the debounce", fakeAsync(() => {
      clientService.search.and.returnValue(of([{ id: 5, name: "Maria" }] as any[]));

      component.searchClients({ query: "mar" });
      expect(clientService.search).not.toHaveBeenCalled();
      tick(300);

      expect(clientService.search).toHaveBeenCalledOnceWith("mar");
      expect(component.clientLookup.suggestions()).toEqual([{ id: 5, name: "Maria" }] as any[]);
    }));

    it("should search products through the API after the debounce", fakeAsync(() => {
      productService.search.and.returnValue(of([{ id: 3, name: "Filtro", salePrice: 40, stockQuantity: 2 }]));

      component.searchProducts({ query: "fil" });
      tick(300);

      expect(productService.search).toHaveBeenCalledOnceWith("fil");
      expect(component.productLookup.suggestions().map((p) => p.name)).toEqual(["Filtro"]);
    }));

    it("should load the selected client's vehicles into the dropdown", () => {
      vehicleService.findByClient.and.returnValue(of(mockVehicles));

      component.onClientSelect({ value: { id: 5, name: "Maria" } });

      expect(component.order.clientId).toBe(5);
      expect(component.order.vehicleId).toBe(0);
      expect(vehicleService.findByClient).toHaveBeenCalledWith(5, false);
      expect(component.clientVehicles).toEqual(mockVehicles);
    });

    it("should not offer inactive vehicles when selecting a client", () => {
      const inactive = { ...mockVehicles[1], active: false };
      vehicleService.findByClient.and.returnValue(
        of([{ ...mockVehicles[0], active: true }, inactive]),
      );

      component.onClientSelect({ value: { id: 5, name: "Maria" } });

      expect(component.clientVehicles.map((v) => v.id)).toEqual([10]);
    });

    it("should reset client and vehicles when the client is cleared", () => {
      component.clientVehicles = mockVehicles;
      component.order.clientId = 5;
      component.order.vehicleId = 10;

      component.onClientClear();

      expect(component.order.clientId).toBe(0);
      expect(component.order.vehicleId).toBe(0);
      expect(component.clientVehicles).toEqual([]);
    });
  });

  describe("item management (create mode, local)", () => {
    beforeEach(() => setup());

    it("should push a valid item locally with a computed totalPrice", () => {
      component.order.items = [];
      component.newItem = { type: "SERVICE", description: "Troca de óleo", quantity: 2, unitPrice: 50 };

      component.addItem();

      expect(component.order.items.length).toBe(1);
      expect(component.order.items[0].totalPrice).toBe(100);
      expect(component.showItemDialog).toBeFalse();
    });

    it("should warn and not add an item with invalid fields", () => {
      component.order.items = [];
      component.newItem = { type: "SERVICE", description: "", quantity: 1, unitPrice: 0 };

      component.addItem();

      expect(component.order.items.length).toBe(0);
      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: "warn" }),
      );
    });

    it("should remove a local item by index", () => {
      component.order.items = [
        { type: "SERVICE", description: "a", quantity: 1, unitPrice: 10 },
        { type: "PART", description: "b", quantity: 1, unitPrice: 20 },
      ];
      component.removeItem(component.order.items[0], 0);
      expect(component.order.items.length).toBe(1);
      expect(component.order.items[0].description).toBe("b");
    });
  });

  describe("item management (edit mode, via API)", () => {
    beforeEach(() => {
      setup();
      component.isEditing.set(true);
      component.order = { id: 1, clientId: 1, vehicleId: 10, items: [] };
    });

    it("should add an item through the service and refresh the order", () => {
      const updated = { id: 1, clientId: 1, vehicleId: 10, items: [{ id: 9 }] } as any;
      serviceOrderService.addItem.and.returnValue(of(updated));
      component.newItem = { type: "PART", description: "Filtro", quantity: 1, unitPrice: 40 };

      component.addItem();

      expect(serviceOrderService.addItem).toHaveBeenCalledWith(1, component.newItem);
      expect(component.order).toEqual(updated);
      expect(component.showItemDialog).toBeFalse();
    });

    it("should remove a persisted item through the service", () => {
      const updated = { id: 1, clientId: 1, vehicleId: 10, items: [] } as any;
      serviceOrderService.removeItem.and.returnValue(of(updated));

      component.removeItem({ id: 7, type: "SERVICE", description: "x", quantity: 1, unitPrice: 10 }, 0);

      expect(serviceOrderService.removeItem).toHaveBeenCalledWith(1, 7);
      expect(component.order).toEqual(updated);
    });
  });

  describe("barcode lookup", () => {
    const scanned = { id: 3, name: "Filtro de óleo", salePrice: 40, stockQuantity: 5, active: true, barcode: "789" };

    beforeEach(() => {
      setup();
      component.openItemDialog();
      component.newItem.type = "PART";
    });

    function pressEnter(code: string): Event {
      component.barcode = code;
      const event = new KeyboardEvent("keydown", { key: "Enter", cancelable: true });
      component.onBarcodeEnter(event);
      return event;
    }

    it("should fill the part from the product found by the code", () => {
      productService.findByBarcode.and.returnValue(of(scanned));

      const event = pressEnter("789");

      expect(event.defaultPrevented).toBeTrue();
      expect(productService.findByBarcode).toHaveBeenCalledOnceWith("789");
      expect(component.selectedProduct).toEqual(scanned);
      expect(component.newItem.productId).toBe(3);
      expect(component.newItem.description).toBe("Filtro de óleo");
      expect(component.newItem.unitPrice).toBe(40);
      expect(component.barcode).toBe("");
      expect(component.lookingUpBarcode()).toBeFalse();
    });

    it("should trim the code before searching", () => {
      productService.findByBarcode.and.returnValue(of(scanned));

      pressEnter("  789\n");

      expect(productService.findByBarcode).toHaveBeenCalledOnceWith("789");
    });

    it("should do nothing for an empty code", () => {
      pressEnter("   ");

      expect(productService.findByBarcode).not.toHaveBeenCalled();
    });

    it("should warn and keep the item untouched when the code is unknown", () => {
      productService.findByBarcode.and.returnValue(throwError(() => ({ status: 404 })));

      pressEnter("000");

      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({
          severity: "warn",
          detail: "Nenhum produto cadastrado com o código 000",
        }),
      );
      expect(component.newItem.productId).toBeUndefined();
      expect(component.newItem.description).toBe("");
      expect(component.barcode).toBe("000");
      expect(component.lookingUpBarcode()).toBeFalse();
    });

    it("should warn and not fill the item when the product is inactive", () => {
      productService.findByBarcode.and.returnValue(of({ ...scanned, active: false }));

      pressEnter("789");

      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: "warn", summary: "Produto inativo" }),
      );
      expect(component.selectedProduct).toBeNull();
      expect(component.newItem.productId).toBeUndefined();
      expect(component.newItem.description).toBe("");
    });

    it("should report a failure other than not found as an error", () => {
      productService.findByBarcode.and.returnValue(throwError(() => ({ status: 500 })));

      pressEnter("789");

      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({
          severity: "error",
          detail: "Não foi possível consultar o código de barras",
        }),
      );
    });

    it("should ignore another Enter while a lookup is running", () => {
      const pending = new Subject<typeof scanned>();
      productService.findByBarcode.and.returnValue(pending);

      pressEnter("789");
      pressEnter("789");
      expect(productService.findByBarcode).toHaveBeenCalledTimes(1);
      expect(component.lookingUpBarcode()).toBeTrue();

      pending.next(scanned);
      pending.complete();
      expect(component.lookingUpBarcode()).toBeFalse();
    });

    it("should clear the typed code when the dialog is reopened or the type changes", () => {
      component.barcode = "123";
      component.onItemTypeChange();
      expect(component.barcode).toBe("");

      component.barcode = "123";
      component.openItemDialog();
      expect(component.barcode).toBe("");
    });
  });

  describe("localTotal", () => {
    beforeEach(() => setup());

    it("should sum item totals and subtract the discount", () => {
      component.order.items = [
        { type: "SERVICE", description: "a", quantity: 2, unitPrice: 50 },
        { type: "PART", description: "b", quantity: 1, unitPrice: 30, totalPrice: 30 },
      ];
      component.order.discountAmount = 10;
      expect(component.localTotal).toBe(120);
    });

    it("should be 0 when there are no items", () => {
      component.order.items = [];
      component.order.discountAmount = 0;
      expect(component.localTotal).toBe(0);
    });
  });

  describe("onSubmit", () => {
    beforeEach(() => setup());

    it("should warn and not call the service when client or vehicle is missing", () => {
      component.order = { clientId: 0, vehicleId: 0, items: [] };
      component.onSubmit();
      expect(serviceOrderService.create).not.toHaveBeenCalled();
      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: "warn" }),
      );
    });

    it("should create and navigate to the saved order", fakeAsync(() => {
      component.order = { clientId: 1, vehicleId: 10, items: [], discountAmount: 0 };
      serviceOrderService.create.and.returnValue(
        of({ id: 99, clientId: 1, vehicleId: 10, status: "QUOTE" } as any),
      );

      component.onSubmit();

      expect(serviceOrderService.create).toHaveBeenCalled();
      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: "success", detail: "Orçamento criado" }),
      );
      expect(router.navigate).toHaveBeenCalledWith(["/service-orders", 99]);
    }));

    it("should surface the backend error and stop saving", fakeAsync(() => {
      component.order = { clientId: 1, vehicleId: 10, items: [] };
      serviceOrderService.create.and.returnValue(
        throwError(() => ({ error: { message: "O veículo não pertence ao cliente selecionado" } })),
      );

      component.onSubmit();
      tick();

      expect(component.saving()).toBeFalse();
      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: "error" }),
      );
    }));
  });

  describe("edit mode", () => {
    beforeEach(() => {
      serviceOrderService.findById.and.returnValue(
        of({ id: 1, clientId: 5, vehicleId: 10, status: "OPEN", items: [] } as any),
      );
      clientService.findById.and.returnValue(of({ id: 5, name: "Maria" } as any));
      vehicleService.findByClient.and.returnValue(of(mockVehicles));
      setup({ get: (key: string) => (key === "id" ? "1" : null) });
    });

    it("should load the order, its client, and the client's vehicles", () => {
      component.ngOnInit();
      expect(component.isEditing()).toBeTrue();
      expect(serviceOrderService.findById).toHaveBeenCalledWith(1);
      expect(component.selectedClient?.name).toBe("Maria");
      expect(vehicleService.findByClient).toHaveBeenCalledWith(5, true);
      expect(component.clientVehicles).toEqual(mockVehicles);
    });

    it("should keep the order's inactive vehicle and drop other inactive ones", () => {
      vehicleService.findByClient.and.returnValue(
        of([
          { ...mockVehicles[0], active: false },
          { ...mockVehicles[1], active: false },
          { id: 12, clientId: 5, licensePlate: "QWE-0001", active: true },
        ] as any[]),
      );

      component.ngOnInit();

      expect(component.order.vehicleId).toBe(10);
      expect(component.clientVehicles.map((v) => v.id)).toEqual([10, 12]);
    });

    it("should fetch the order's vehicle when it was transferred to another client", () => {
      const transferred = { id: 10, clientId: 8, licensePlate: "ABC-1234", brand: "Honda", model: "CG 160" } as any;
      vehicleService.findByClient.and.returnValue(of([mockVehicles[1]]));
      vehicleService.findById.and.returnValue(of(transferred));

      component.ngOnInit();

      expect(vehicleService.findById).toHaveBeenCalledWith(10);
      expect(component.clientVehicles.map((v) => v.id)).toEqual([11, 10]);
      expect(component.order.clientId).toBe(5);
      expect(component.order.vehicleId).toBe(10);
    });

    it("should show the transferred vehicle even when the client has no other vehicle", () => {
      const transferred = { id: 10, clientId: 8, licensePlate: "ABC-1234", brand: "Honda", model: "CG 160" } as any;
      vehicleService.findByClient.and.returnValue(of([]));
      vehicleService.findById.and.returnValue(of(transferred));

      component.ngOnInit();

      expect(component.clientVehicles).toEqual([transferred]);
    });

    it("should not fetch the vehicle again when it is already in the client's list", () => {
      component.ngOnInit();
      expect(vehicleService.findById).not.toHaveBeenCalled();
    });

    it("should keep the client's vehicles when the order's vehicle cannot be fetched", () => {
      vehicleService.findByClient.and.returnValue(of([mockVehicles[1]]));
      vehicleService.findById.and.returnValue(throwError(() => new Error("404")));

      component.ngOnInit();

      expect(component.clientVehicles).toEqual([mockVehicles[1]]);
    });

    it("should list only the new client's current vehicles after changing the client", () => {
      component.ngOnInit();
      vehicleService.findById.calls.reset();
      vehicleService.findByClient.and.returnValue(of([mockVehicles[1]]));

      component.onClientSelect({ value: { id: 8, name: "Joao" } });

      expect(component.order.vehicleId).toBe(0);
      expect(vehicleService.findById).not.toHaveBeenCalled();
      expect(component.clientVehicles).toEqual([mockVehicles[1]]);
    });

    it("should keep client and vehicle when saving a transferred-vehicle order", () => {
      const transferred = { id: 10, clientId: 8, licensePlate: "ABC-1234", brand: "Honda", model: "CG 160" } as any;
      vehicleService.findByClient.and.returnValue(of([]));
      vehicleService.findById.and.returnValue(of(transferred));
      serviceOrderService.update.and.returnValue(
        of({ id: 1, clientId: 5, vehicleId: 10, status: "OPEN", items: [] } as any),
      );
      component.ngOnInit();

      component.onSubmit();

      expect(serviceOrderService.update).toHaveBeenCalledWith(
        1,
        jasmine.objectContaining({ clientId: 5, vehicleId: 10 }),
      );
    });

    it("should not offer inactive vehicles of another client chosen while editing", () => {
      component.ngOnInit();
      vehicleService.findByClient.calls.reset();
      vehicleService.findByClient.and.returnValue(
        of([
          { ...mockVehicles[1], active: false },
          { id: 12, clientId: 8, licensePlate: "QWE-0001", active: true },
        ] as any[]),
      );

      component.onClientSelect({ value: { id: 8, name: "Joao" } });

      expect(vehicleService.findByClient).toHaveBeenCalledWith(8, false);
      expect(component.clientVehicles.map((v) => v.id)).toEqual([12]);
    });

    it("should redirect when the order is not found", () => {
      serviceOrderService.findById.and.returnValue(throwError(() => new Error("404")));
      component.ngOnInit();
      expect(router.navigate).toHaveBeenCalledWith(["/service-orders"]);
    });

    it("should change status through the service after confirmation", () => {
      confirmationService.confirm.and.callFake((c: any) => {
        c.accept();
        return confirmationService;
      });
      component.order = { id: 1, clientId: 5, vehicleId: 10, status: "OPEN", items: [] };
      serviceOrderService.changeStatus.and.returnValue(
        of({ id: 1, status: "IN_PROGRESS" } as any),
      );

      component.changeStatus("IN_PROGRESS");

      expect(serviceOrderService.changeStatus).toHaveBeenCalledWith(1, "IN_PROGRESS");
      expect(component.order.status).toBe("IN_PROGRESS");
    });

    it("should load the decision history of the order", () => {
      const history = [{ id: 1, decision: "APPROVED" }] as any[];
      serviceOrderService.findDecisions.and.returnValue(of(history));

      component.ngOnInit();

      expect(serviceOrderService.findDecisions).toHaveBeenCalledWith(1);
      expect(component.decisions()).toEqual(history);
    });

    it("should show an empty history when the decisions cannot be loaded", () => {
      serviceOrderService.findDecisions.and.returnValue(throwError(() => new Error("boom")));

      component.ngOnInit();

      expect(component.decisions()).toEqual([]);
    });
  });

  describe("quote decision", () => {
    const quote: ServiceOrder = { id: 1, clientId: 5, vehicleId: 10, status: "QUOTE", items: [], totalAmount: 10 };

    beforeEach(() => {
      setup();
      component.isEditing.set(true);
      component.order = { ...quote };
      confirmationService.confirm.and.callFake((c: any) => {
        c.accept();
        return confirmationService;
      });
    });

    it("should let admins and operators decide, and nobody else", () => {
      currentUser.set(userWithRole("ADMIN"));
      expect(component.canDecideQuote).toBeTrue();
      currentUser.set(userWithRole("OPERADOR"));
      expect(component.canDecideQuote).toBeTrue();
      currentUser.set(userWithRole("MECANICO"));
      expect(component.canDecideQuote).toBeFalse();
      currentUser.set(null);
      expect(component.canDecideQuote).toBeFalse();
    });

    it("requires items and a positive total to send a quote link", () => {
      currentUser.set(userWithRole("OPERADOR"));
      expect(component.canSendQuoteLink).toBeFalse();
      for (const totalAmount of [undefined, 0, -10]) {
        component.order = { ...quote, totalAmount, items: [{ type: "SERVICE", description: "Teste", quantity: 1, unitPrice: 10 }] };
        expect(component.canSendQuoteLink).toBeFalse();
        component.confirmQuoteLink();
      }
      expect(serviceOrderService.createQuoteLink).not.toHaveBeenCalled();
    });

    it("creates a quote link only for staff and a quote with items", () => {
      component.order = { ...quote, items: [{ type: "SERVICE", description: "Teste", quantity: 1, unitPrice: 10 }] };
      currentUser.set(userWithRole("MECANICO"));
      expect(component.canSendQuoteLink).toBeFalse();
      component.confirmQuoteLink();
      expect(serviceOrderService.createQuoteLink).not.toHaveBeenCalled();
      currentUser.set(userWithRole("OPERADOR"));
      serviceOrderService.createQuoteLink.and.returnValue(of({ link: "https://example.com/orcamento/test", expiresAt: "2027-01-01", emailSent: false }));
      component.confirmQuoteLink();
      expect(serviceOrderService.createQuoteLink).toHaveBeenCalledWith(1);
      expect(component.generatedQuoteLink()?.emailSent).toBeFalse();
      expect(component.quoteLink()?.status).toBe("PENDING");
      serviceOrderService.createQuoteLink.and.returnValue(throwError(() => ({ status: 409, error: { message: "Conflito" } })));
      component.confirmQuoteLink();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ detail: "Conflito" }));
    });

    it("copies the generated quote link and handles clipboard failures", async () => {
      const link = "https://example.com/orcamento/test";
      component.generatedQuoteLink.set({ link, expiresAt: "2027-01-01", emailSent: true });
      const clipboard = spyOn(navigator.clipboard, "writeText").and.returnValue(Promise.resolve());
      await component.copyQuoteLink();
      expect(clipboard).toHaveBeenCalledWith(link);
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ summary: "Link copiado" }));
      clipboard.and.returnValue(Promise.reject(new Error("Clipboard unavailable")));
      await component.copyQuoteLink();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: "warn" }));
    });

    it("should keep a quote editable and cancellable, and a rejected order locked", () => {
      expect(component.isEditable).toBeTrue();
      expect(component.canChangeStatus).toBeTrue();

      component.order = { ...quote, status: "REJECTED" };

      expect(component.isEditable).toBeFalse();
      expect(component.canChangeStatus).toBeFalse();
    });

    it("should approve the quote after confirmation and reload the decisions", () => {
      const approved: ServiceOrder = {
        ...quote,
        status: "OPEN",
        approvedAt: "2026-01-01T10:00:00",
        approvedByUserName: "Admin",
        approvedTotal: 100,
      };
      const history = [{ id: 1, decision: "APPROVED" }] as any[];
      serviceOrderService.approve.and.returnValue(of(approved));
      serviceOrderService.findDecisions.and.returnValue(of(history));

      component.confirmApprove();

      expect(serviceOrderService.approve).toHaveBeenCalledWith(1);
      expect(component.order.status).toBe("OPEN");
      expect(component.decisions()).toEqual(history);
      expect(component.deciding()).toBeFalse();
      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: "success" }),
      );
    });

    it("should not approve when the confirmation is refused", () => {
      confirmationService.confirm.and.returnValue(confirmationService);

      component.confirmApprove();

      expect(serviceOrderService.approve).not.toHaveBeenCalled();
    });

    it("should show the API message when the approval fails", () => {
      serviceOrderService.approve.and.returnValue(
        throwError(() => ({ error: { message: "Estoque insuficiente. Disponível: 1" } })),
      );

      component.approve();

      expect(component.order.status).toBe("QUOTE");
      expect(component.deciding()).toBeFalse();
      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: "error", detail: "Estoque insuficiente. Disponível: 1" }),
      );
    });

    it("should open the rejection dialog with an empty reason", () => {
      component.rejectReason = "antigo";

      component.openRejectDialog();

      expect(component.showRejectDialog).toBeTrue();
      expect(component.rejectReason).toBe("");
    });

    it("should reject the quote with the trimmed reason and close the dialog", () => {
      serviceOrderService.reject.and.returnValue(of({ ...quote, status: "REJECTED" }));
      component.openRejectDialog();
      component.rejectReason = "  Cliente achou caro  ";

      component.reject();

      expect(serviceOrderService.reject).toHaveBeenCalledWith(1, "Cliente achou caro");
      expect(component.order.status).toBe("REJECTED");
      expect(component.showRejectDialog).toBeFalse();
      expect(serviceOrderService.findDecisions).toHaveBeenCalledWith(1);
    });

    it("should reject without a reason when it is blank", () => {
      serviceOrderService.reject.and.returnValue(of({ ...quote, status: "REJECTED" }));
      component.rejectReason = "   ";

      component.reject();

      expect(serviceOrderService.reject).toHaveBeenCalledWith(1, undefined);
    });

    it("should keep the dialog open when the rejection fails", () => {
      serviceOrderService.reject.and.returnValue(
        throwError(() => ({ error: { message: "Só pode ser recusada uma OS com status ORÇAMENTO" } })),
      );
      component.showRejectDialog = true;

      component.reject();

      expect(component.showRejectDialog).toBeTrue();
      expect(component.deciding()).toBeFalse();
      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: "error" }),
      );
    });

    it("should expose the reason of the latest rejection", () => {
      component.decisions.set([
        { decision: "APPROVED", reason: null },
        { decision: "REJECTED", reason: "Mudou de ideia" },
      ] as any[]);

      expect(component.rejectionReasonOfOrder()).toBe("Mudou de ideia");
    });

    it("should label the decisions", () => {
      expect(component.getDecisionLabel("APPROVED")).toBe("Aprovado");
      expect(component.getDecisionLabel("REJECTED")).toBe("Recusado");
      expect(component.getDecisionSeverity("APPROVED")).toBe("success");
      expect(component.getDecisionSeverity("REJECTED")).toBe("danger");
    });
  });

  describe("changing an approved order", () => {
    const approved = {
      id: 1,
      clientId: 5,
      vehicleId: 10,
      status: "OPEN",
      discountAmount: 0,
      approvedAt: "2026-01-01T10:00:00",
      approvedByUserName: "Admin",
      approvedTotal: 100,
      items: [{ id: 7, type: "PART", description: "Filtro", quantity: 1, unitPrice: 40 }],
    } as any;
    const confirmAll = () =>
      confirmationService.confirm.and.callFake((c: any) => {
        c.accept();
        return confirmationService;
      });

    beforeEach(() => {
      setup();
      component.isEditing.set(true);
      component["applyOrder"]({ ...approved });
      component.newItem = { type: "SERVICE", description: "Extra", quantity: 1, unitPrice: 10 };
    });

    it("adds and removes items directly when the API supports addenda", () => {
      const pending: ServiceOrder = { ...approved, hasPendingAddendum: true, pendingAddendumTotal: 10 };
      component["applyOrder"]({ ...approved, hasPendingAddendum: false });
      serviceOrderService.addItem.and.returnValue(of(pending));
      component.addItem();
      expect(confirmationService.confirm).not.toHaveBeenCalled();
      expect(serviceOrderService.addItem).toHaveBeenCalledWith(1, component.newItem);
      expect(component.order.status).toBe("OPEN");
      confirmAll();
      serviceOrderService.removeItem.and.returnValue(of({ ...pending, hasPendingAddendum: false }));
      component.confirmRemoveItem(approved.items[0], 0);
      expect(confirmationService.confirm.calls.mostRecent().args[0].message).not.toContain("volta para");
      expect(serviceOrderService.removeItem).toHaveBeenCalledWith(1, 7);
    });

    it("decides an addendum using the existing endpoints and preserves status", () => {
      const pending: ServiceOrder = { ...approved, hasPendingAddendum: true, pendingAddendumTotal: 10 };
      const decided: ServiceOrder = { ...pending, hasPendingAddendum: false, pendingAddendumTotal: 0 };
      component["applyOrder"](pending);
      serviceOrderService.approve.and.returnValue(of(decided));
      component.approve();
      expect(serviceOrderService.approve).toHaveBeenCalledWith(1);
      expect(component.order.status).toBe("OPEN");
      component["applyOrder"](pending);
      serviceOrderService.reject.and.returnValue(of(decided));
      component.rejectReason = " motivo ";
      component.reject();
      expect(serviceOrderService.reject).toHaveBeenCalledWith(1, "motivo");
      expect(component.order.hasPendingAddendum).toBeFalse();
    });

    it("allows linking an addendum and prevents completion and discount reductions", () => {
      component["applyOrder"]({ ...approved, status: "IN_PROGRESS", hasPendingAddendum: true, totalAmount: 110, discountAmount: 10 });
      expect(component.canSendQuoteLink).toBeTrue();
      expect(component.approvedTermsLocked).toBeTrue();
      component.changeStatus("COMPLETED");
      expect(confirmationService.confirm).not.toHaveBeenCalled();
      expect(serviceOrderService.changeStatus).not.toHaveBeenCalled();
      component.order.discountAmount = 5;
      component.onSubmit();
      expect(serviceOrderService.update).not.toHaveBeenCalled();
      expect(component.discountReduced).toBeTrue();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({
        detail: "Em OS aprovada o desconto só pode ser aumentado.",
      }));
    });

    it("keeps pending items after the API rejects an addendum decision", () => {
      component["applyOrder"]({ ...approved, hasPendingAddendum: true });
      serviceOrderService.approve.and.returnValue(throwError(() => ({ status: 400, error: { message: "Estoque insuficiente" } })));
      component.approve();
      expect(component.order.hasPendingAddendum).toBeTrue();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ detail: "Estoque insuficiente" }));
    });

    it("shows the API error when the new order total is below the amount paid", () => {
      const detail = "O total da OS não pode ficar abaixo do valor já pago. Estorne um pagamento antes.";
      serviceOrderService.update.and.returnValue(throwError(() => ({ status: 400, error: { message: detail } })));
      component.onSubmit();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: "error", detail }));
    });

    it("should save without asking when only the notes or the mileage change", () => {
      serviceOrderService.update.and.returnValue(of({ ...approved, notes: "Ok" }));
      component.order.notes = "Ok";
      component.order.entryMileage = 1000;

      component.onSubmit();

      expect(confirmationService.confirm).not.toHaveBeenCalled();
      expect(serviceOrderService.update).toHaveBeenCalled();
      expect(component.order.status).toBe("OPEN");
    });

  });

  describe("printing", () => {
    beforeEach(() => setup());

    it("should not offer printing for an order that was not saved yet", () => {
      expect(component.canPrint).toBeFalse();
    });

    it("should offer printing once a saved order is loaded", () => {
      component.isEditing.set(true);
      component.loading.set(false);
      component.order = { id: 1, clientId: 1, vehicleId: 10, items: [] };

      expect(component.canPrint).toBeTrue();
    });

    it("should not offer printing while the order is loading", () => {
      component.isEditing.set(true);
      component.loading.set(true);
      component.order = { id: 1, clientId: 1, vehicleId: 10, items: [] };

      expect(component.canPrint).toBeFalse();
    });

    it("should open the print dialog through the print service", () => {
      component.print();

      expect(printService.print).toHaveBeenCalledTimes(1);
    });
  });

  describe("display helpers", () => {
    beforeEach(() => setup());

    it("should map status to labels", () => {
      expect(component.getStatusLabel("OPEN")).toBe("Aberta");
      expect(component.getStatusLabel("COMPLETED")).toBe("Concluída");
      expect(component.getStatusLabel("QUOTE")).toBe("Orçamento");
      expect(component.getStatusLabel("REJECTED")).toBe("Recusada");
    });

    it("should map status to severities", () => {
      expect(component.getStatusSeverity("COMPLETED")).toBe("success");
      expect(component.getStatusSeverity("CANCELLED")).toBe("danger");
      expect(component.getStatusSeverity("QUOTE")).toBe("secondary");
      expect(component.getStatusSeverity("REJECTED")).toBe("danger");
    });

    it("should map item types", () => {
      expect(component.getItemTypeLabel("SERVICE")).toBe("Serviço");
      expect(component.getItemTypeLabel("PART")).toBe("Peça");
    });
  });
});
describe("ServiceOrderFormComponent print action", () => {
  let fixture: ComponentFixture<ServiceOrderFormComponent>;
  let printService: jasmine.SpyObj<PrintService>;

  const savedOrder = {
    id: 8,
    clientId: 5,
    clientName: "Maria",
    vehicleId: 10,
    status: "CANCELLED",
    totalAmount: 0,
    items: [],
  } as any;

  const emptyPage = { content: [], totalElements: 0, totalPages: 0, size: 20, number: 0 };

  const configure = async (id: string | null, workshop: WorkshopSettings = EMPTY_WORKSHOP) => {
    printService = jasmine.createSpyObj("PrintService", ["print"]);
    const serviceOrderService = jasmine.createSpyObj("ServiceOrderService", ["findById", "findDecisions", "getQuoteLink", "createQuoteLink", "findCancellationRequests"]);
    serviceOrderService.getQuoteLink.and.returnValue(throwError(() => ({ status: 404 })));
    serviceOrderService.findDecisions.and.returnValue(of([]));
    serviceOrderService.findCancellationRequests.and.returnValue(of([]));
    const clientService = jasmine.createSpyObj("ClientService", ["findAll", "findById"]);
    const vehicleService = jasmine.createSpyObj("VehicleService", ["findByClient"]);
    const productService = jasmine.createSpyObj("ProductService", ["findAll"]);
    serviceOrderService.findById.and.returnValue(of(savedOrder));
    clientService.findAll.and.returnValue(of(emptyPage));
    clientService.findById.and.returnValue(of({ id: 5, name: "Maria" }));
    vehicleService.findByClient.and.returnValue(of([]));
    productService.findAll.and.returnValue(of(emptyPage));

    await TestBed.configureTestingModule({
      imports: [ServiceOrderFormComponent],
      providers: [
        { provide: ServiceCatalogService, useValue: { findAllActive: () => lookupOf([]) } },
        { provide: FiscalDocumentService, useValue: { listByOrder: () => of([]) } },
        { provide: WorkshopService, useValue: { get: () => of(workshop) } },
        provideRouter([]),
        provideNoopAnimations(),
        { provide: ServiceOrderService, useValue: serviceOrderService },
        { provide: ClientService, useValue: clientService },
        { provide: VehicleService, useValue: vehicleService },
        { provide: ProductService, useValue: productService },
        { provide: PrintService, useValue: printService },
        { provide: AuthService, useValue: authServiceFor(signal<User | null>(userWithRole("ADMIN"))) },
        { provide: UserService, useValue: userServiceStub() },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap(id ? { id } : {}) } } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ServiceOrderFormComponent);
    fixture.detectChanges();
  };

  const printButton = (): HTMLButtonElement | null =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>("button[icon='pi pi-print']");

  it("should print the saved order through the print service", async () => {
    await configure("8");

    printButton()?.click();

    expect(printService.print).toHaveBeenCalledTimes(1);
  });

  it("should render the printable document of the saved order", async () => {
    await configure("8");

    const document = (fixture.nativeElement as HTMLElement).querySelector("app-service-order-print");
    expect(document?.textContent).toContain("Ordem de Serviço #8");
    expect(document?.querySelector(".cancelled-stamp")).not.toBeNull();
  });

  it("renders the workshop returned by the API in the printable order", async () => {
    await configure("8", { ...EMPTY_WORKSHOP, name: "Oficina Exemplo", document: "11222333000181" });
    const document = (fixture.nativeElement as HTMLElement).querySelector("app-service-order-print");
    expect(document?.textContent).toContain("Oficina Exemplo");
    expect(document?.textContent).toContain("11.222.333/0001-81");
  });

  it("should keep the screen content out of the printed page", async () => {
    await configure("8");

    expect((fixture.nativeElement as HTMLElement).querySelector(".page-container.no-print")).not.toBeNull();
  });

  it("should offer to create a quote when starting a new order", async () => {
    await configure(null);

    const labels = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll("button")).map((b) =>
      (b.textContent ?? "").trim(),
    );
    expect(labels).toContain("Criar Orçamento");
    expect((fixture.nativeElement as HTMLElement).querySelector(".decisions-card")).toBeNull();
  });

  it("should not offer printing while creating a new order", async () => {
    await configure(null);

    expect(printButton()).toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelector("app-service-order-print")).toBeNull();
  });
});


describe("ServiceOrderFormComponent template", () => {
  let fixture: ComponentFixture<ServiceOrderFormComponent>;
  let clientService: jasmine.SpyObj<ClientService>;
  let productService: jasmine.SpyObj<ProductService>;
  let serviceOrderService: jasmine.SpyObj<ServiceOrderService>;
  let vehicleService: jasmine.SpyObj<VehicleService>;
  let currentUser: WritableSignal<User | null>;
  let userService: jasmine.SpyObj<UserService>;
  let decisions: any[];

  async function render(status: string, extra: Record<string, unknown> = {}): Promise<HTMLElement> {
    serviceOrderService.findById.and.returnValue(
      of({ id: 1, clientId: 5, vehicleId: 10, status, items: [], ...extra } as any),
    );
    serviceOrderService.findDecisions.and.returnValue(of(decisions));
    fixture = TestBed.createComponent(ServiceOrderFormComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function buttonLabels(root: HTMLElement): string[] {
    return Array.from(root.querySelectorAll("button"))
      .map((button) => (button.textContent ?? "").trim())
      .filter((label) => label.length > 0);
  }

  beforeEach(async () => {
    serviceOrderService = jasmine.createSpyObj("ServiceOrderService", [
      "findById", "create", "update", "addItem", "removeItem", "changeStatus",
      "approve", "reject", "findDecisions", "getQuoteLink", "createQuoteLink", "findCancellationRequests", "resendNotification",
    ]);
    decisions = [];
    serviceOrderService.getQuoteLink.and.returnValue(throwError(() => ({ status: 404 })));
    serviceOrderService.findDecisions.and.returnValue(of(decisions));
    serviceOrderService.findCancellationRequests.and.returnValue(of([]));
    currentUser = signal<User | null>(userWithRole("OPERADOR"));
    userService = userServiceStub();
    clientService = jasmine.createSpyObj("ClientService", ["search", "findById"]);
    vehicleService = jasmine.createSpyObj("VehicleService", ["findByClient", "findById"]);
    productService = jasmine.createSpyObj("ProductService", ["search", "findByBarcode"]);
    clientService.search.and.returnValue(of([]));
    clientService.findById.and.returnValue(of({ id: 5, name: "Maria" }));
    productService.search.and.returnValue(of([]));
    vehicleService.findByClient.and.returnValue(
      of([{ id: 10, clientId: 5, licensePlate: "ABC1234", brand: "Honda", model: "CG 160" }]),
    );

    await TestBed.configureTestingModule({
      imports: [ServiceOrderFormComponent],
      providers: [
        { provide: ServiceCatalogService, useValue: { findAllActive: () => lookupOf([]) } },
        { provide: FiscalDocumentService, useValue: { listByOrder: () => of([]) } },
        { provide: WorkshopService, useValue: { get: () => of({ name: null }) } },
        provideNoopAnimations(),
        provideRouter([]),
        { provide: PaymentService, useValue: paymentServiceStub() },
        { provide: ServiceOrderService, useValue: serviceOrderService },
        { provide: ClientService, useValue: clientService },
        { provide: VehicleService, useValue: vehicleService },
        { provide: ProductService, useValue: productService },
        { provide: AuthService, useValue: authServiceFor(currentUser) },
        { provide: UserService, useValue: userService },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => "1" } } } },
      ],
    }).compileComponents();
  });

  for (const role of ["ADMIN", "OPERADOR", "MECANICO"] as const) {
    it("shows addendum information and appropriate actions for " + role, async () => {
      currentUser.set(userWithRole(role));
      const root = await render("IN_PROGRESS", {
        approvedAt: "2026-01-01T10:00:00", responsibleId: 1,
        hasPendingAddendum: true, pendingAddendumTotal: 25, totalAmount: 100,
        items: [{ type: "SERVICE", description: "Extra", quantity: 1, unitPrice: 25, pendingApproval: true }],
      });
      expect(root.textContent).toContain("Aditivo pendente");
      expect(root.textContent).toContain("Aguardando aprovação");
      const labels = buttonLabels(root);
      for (const label of ["Aprovar aditivo", "Recusar aditivo", "Enviar aditivo ao cliente"]) {
        expect(labels.includes(label)).toBe(role !== "MECANICO");
      }
      const complete = Array.from(root.querySelectorAll("button")).find(button => button.textContent?.trim() === "Concluir");
      expect(complete?.disabled).toBeTrue();
    });
  }

  it("shows the latest quote link state and the send action", async () => {
    serviceOrderService.getQuoteLink.and.returnValue(of({ status: "REVOKED", expiresAt: "2027-01-01", decidedAt: null }));
    const root = await render("QUOTE", { items: [{ type: "SERVICE", description: "Teste", quantity: 1, unitPrice: 10 }] });
    expect(root.textContent).toContain("Revogado");
    expect(buttonLabels(root)).toContain("Enviar orçamento ao cliente");
  });

  it("shows the completion notification and hides the link for mechanics", async () => {
    currentUser.set(userWithRole("MECANICO"));
    const root = await render("COMPLETED", { completionNotifiedAt: "2027-01-01T12:00:00" });
    expect(root.textContent).toContain("Cliente avisado em");
    expect(serviceOrderService.getQuoteLink).not.toHaveBeenCalled();
    expect(buttonLabels(root)).not.toContain("Enviar orçamento ao cliente");
    expect(root.querySelector('a[href^="https://wa.me/"]')).toBeNull();
  });

  for (const role of ["ADMIN", "OPERADOR", "MECANICO"] as const) {
    it("shows resend for eligible completed orders for " + role, async () => {
      currentUser.set(userWithRole(role));
      clientService.findById.and.returnValue(of({ id: 5, name: "Maria", email: "maria@example.com" }));
      const root = await render("COMPLETED");
      expect(buttonLabels(root).includes("Reenviar aviso")).toBe(role !== "MECANICO");
    });
  }

  it("hides resend when delivery is recorded", async () => {
    clientService.findById.and.returnValue(of({ id: 5, name: "Maria", email: "maria@example.com" }));
    const root = await render("COMPLETED", { completionNotifiedAt: "2027-01-01T12:00:00" });
    expect(buttonLabels(root)).not.toContain("Reenviar aviso");
    expect(root.textContent).toContain("Cliente avisado em");
  });

  it("hides resend when the customer has no email", async () => {
    const root = await render("COMPLETED");
    expect(buttonLabels(root)).not.toContain("Reenviar aviso");
  });

  it("hides resend for an unfinished order", async () => {
    clientService.findById.and.returnValue(of({ id: 5, name: "Maria", email: "maria@example.com" }));
    const root = await render("OPEN");
    expect(buttonLabels(root)).not.toContain("Reenviar aviso");
  });

  it("requests a resend once while loading and shows success", async () => {
    clientService.findById.and.returnValue(of({ id: 5, name: "Maria", email: "maria@example.com" }));
    const response = new Subject<void>();
    serviceOrderService.resendNotification.and.returnValue(response);
    const root = await render("COMPLETED");
    const messages = spyOn(fixture.debugElement.injector.get(MessageService), "add");
    const button = root.querySelector<HTMLButtonElement>('button[label="Reenviar aviso"]');
    button?.click();
    fixture.componentInstance.resendNotification();
    fixture.detectChanges();
    expect(button?.disabled).toBeTrue();
    expect(serviceOrderService.resendNotification).toHaveBeenCalledOnceWith(1);
    response.next();
    response.complete();
    fixture.detectChanges();
    expect(button?.disabled).toBeFalse();
    expect(messages).toHaveBeenCalledWith(jasmine.objectContaining({ severity: "success", summary: "Reenvio solicitado" }));
  });

  it("displays the API error for a resend", async () => {
    clientService.findById.and.returnValue(of({ id: 5, name: "Maria", email: "maria@example.com" }));
    serviceOrderService.resendNotification.and.returnValue(throwError(() => ({
      status: 400, error: { message: "Nenhum aviso com falha definitiva" },
    })));
    const root = await render("COMPLETED");
    const messages = spyOn(fixture.debugElement.injector.get(MessageService), "add");
    root.querySelector<HTMLButtonElement>('button[label="Reenviar aviso"]')?.click();
    expect(messages).toHaveBeenCalledWith(jasmine.objectContaining({
      severity: "error", detail: "Nenhum aviso com falha definitiva",
    }));
    expect(fixture.componentInstance.resendingNotification()).toBeFalse();
  });

  it("offers a WhatsApp pickup notification for a valid customer phone", async () => {
    clientService.findById.and.returnValue(of({ id: 5, name: "Maria", phone: "11988881001" }));
    const root = await render("COMPLETED", { totalAmount: 50, vehicleModel: "CG 160", vehiclePlate: "ABC1234" });
    const link = root.querySelector<HTMLAnchorElement>('a[href^="https://wa.me/"]');
    expect(link?.href).toBe("https://wa.me/5511988881001?text=" + encodeURIComponent(`Sua moto CG 160 (ABC1234) está pronta para retirada. Total: ${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(50)}. OS #1.`));
    expect(link?.target).toBe("_blank");
    expect(link?.rel).toBe("noopener noreferrer");
  });

  it("hides the pickup action for an invalid phone", async () => {
    clientService.findById.and.returnValue(of({ id: 5, name: "Maria", phone: "123" }));
    const root = await render("COMPLETED");
    expect(root.querySelector('a[href^="https://wa.me/"]')).toBeNull();
  });

  it("offers the generated public quote link on WhatsApp", async () => {
    clientService.findById.and.returnValue(of({ id: 5, name: "Maria", phone: "11988881001" }));
    await render("QUOTE", { totalAmount: 50 });
    fixture.componentInstance.generatedQuoteLink.set({ link: "https://example.com/quote", emailSent: false, expiresAt: "2027-01-01" });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const link = (fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>('a[href^="https://wa.me/"]');
    expect(link?.href).toContain("https://wa.me/5511988881001?text=");
    expect(decodeURIComponent(link?.href ?? "")).toContain("https://example.com/quote");
    expect(decodeURIComponent(link?.href ?? "")).toContain("OS #1");
    fixture.componentInstance.selectedClient = { id: 5, name: "Maria" };
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('a[href^="https://wa.me/"]')).toBeNull();
  });

  it("uses the same full total as the public addendum", async () => {
    clientService.findById.and.returnValue(of({ id: 5, name: "Maria", phone: "11988881001" }));
    await render("IN_PROGRESS", { approvedAt: "2026-01-01T10:00:00", hasPendingAddendum: true, pendingAddendumTotal: 25, totalAmount: 100 });
    fixture.componentInstance.generatedQuoteLink.set({ link: "https://example.com/addendum", emailSent: false, expiresAt: "2027-01-01" });
    const message = decodeURIComponent(fixture.componentInstance.quoteWhatsAppLink ?? "");
    expect(message).toContain("aditivo");
    expect(message).toContain(new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(100));
    currentUser.set(userWithRole("MECANICO"));
    expect(fixture.componentInstance.quoteWhatsAppLink).toBeNull();
  });

  it("should offer resume and cancel, and keep the order locked, while waiting for parts", async () => {
    const root = await render("WAITING_PARTS");
    const labels = buttonLabels(root);

    expect(labels).toContain("Retomar");
    expect(labels).toContain("Cancelar OS");
    expect(labels).not.toContain("Adicionar Item");
    expect(labels).not.toContain("Salvar Alterações");
    expect(root.querySelector<HTMLTextAreaElement>("#notes")?.disabled).toBeTrue();
  });

  it("should offer start and cancel for an open order", async () => {
    const labels = buttonLabels(await render("OPEN"));

    expect(labels).toContain("Iniciar");
    expect(labels).toContain("Cancelar OS");
    expect(labels).toContain("Adicionar Item");
  });

  it("should offer waiting parts, complete and cancel for an order in progress", async () => {
    const labels = buttonLabels(await render("IN_PROGRESS"));

    expect(labels).toContain("Aguardando Peças");
    expect(labels).toContain("Concluir");
    expect(labels).toContain("Cancelar OS");
  });

  for (const status of ["COMPLETED", "CANCELLED", "REJECTED"]) {
    it(`should offer no status actions for a ${status} order`, async () => {
      const root = await render(status);
      const labels = buttonLabels(root);

      expect(root.querySelector(".status-actions")).toBeNull();
      expect(labels).not.toContain("Cancelar OS");
      expect(labels).not.toContain("Retomar");
      expect(labels).not.toContain("Adicionar Item");
    });
  }

  it("should offer approve, reject and cancel, and keep a quote editable", async () => {
    const root = await render("QUOTE");
    const labels = buttonLabels(root);

    expect(labels).toContain("Aprovar orçamento");
    expect(labels).toContain("Recusar orçamento");
    expect(labels).toContain("Cancelar OS");
    expect(labels).toContain("Adicionar Item");
    expect(labels).toContain("Salvar Alterações");
    expect(labels).not.toContain("Iniciar");
    expect(root.querySelector<HTMLTextAreaElement>("#notes")?.disabled).toBeFalse();
    expect(root.querySelector(".order-notice")?.textContent).toContain("aguardando a aprovação do cliente");
  });

  it("should offer to approve a quote that has no items", async () => {
    const root = await render("QUOTE", { items: [] });

    const approve = Array.from(root.querySelectorAll("button")).find(
      (button) => (button.textContent ?? "").trim() === "Aprovar orçamento",
    );
    expect(approve).toBeDefined();
    expect(approve?.disabled).toBeFalse();
  });

  it("should hide approve, reject and the direct cancellation from the responsible mechanic", async () => {
    currentUser.set(userWithRole("MECANICO"));

    const labels = buttonLabels(await render("QUOTE", { responsibleId: 1 }));

    expect(labels).not.toContain("Aprovar orçamento");
    expect(labels).not.toContain("Recusar orçamento");
    expect(labels).not.toContain("Cancelar OS");
    expect(labels).toContain("Adicionar Item");
  });

  it("should not offer approve and reject once the quote was decided", async () => {
    const labels = buttonLabels(await render("OPEN", { approvedAt: "2026-01-01T10:00:00" }));

    expect(labels).not.toContain("Aprovar orçamento");
    expect(labels).not.toContain("Recusar orçamento");
    expect(labels).toContain("Iniciar");
  });

  it("should show who approved, when and the approved total", async () => {
    const root = await render("OPEN", {
      approvedAt: "2026-03-05T14:30:00",
      approvedByUserName: "Maria Operadora",
      approvedTotal: 250,
    });

    const summary = root.querySelector(".order-notice.approved")?.textContent ?? "";
    expect(summary).toContain("Maria Operadora");
    expect(summary).toContain("05/03/2026 14:30");
    expect(summary).toContain("250,00");
  });

  it("should not show approval information for an order from before quotes", async () => {
    const root = await render("OPEN", { approvedAt: null });

    expect(root.querySelector(".order-notice.approved")).toBeNull();
  });

  it("should show the rejection and its reason on a rejected order", async () => {
    decisions = [{ id: 1, decision: "REJECTED", reason: "Cliente achou caro" }];

    const root = await render("REJECTED");

    expect(root.querySelector(".order-notice")?.textContent).toContain("Orçamento recusado");
    expect(root.querySelector(".order-notice")?.textContent).toContain("Cliente achou caro");
  });

  it("displays the decision scope when supplied", async () => {
    decisions = [
      { id: 1, decision: "APPROVED", scope: "ORDER" },
      { id: 2, decision: "REJECTED", scope: "ADDENDUM" },
    ];
    const root = await render("OPEN", { approvedAt: "2026-01-01", hasPendingAddendum: false });
    const rows = root.querySelectorAll(".decisions-card tbody tr");
    expect(rows[0].textContent).toContain("Orçamento");
    expect(rows[1].textContent).toContain("Aditivo");
    expect(root.querySelector(".order-notice.approved")?.textContent).not.toContain("volta para");
  });

  it("should list the decision history", async () => {
    decisions = [
      {
        id: 1,
        serviceOrderId: 1,
        decision: "APPROVED",
        decidedAt: "2026-03-05T14:30:00",
        decidedByUserId: 1,
        decidedByUserName: "Maria Operadora",
        totalAmount: 250,
        reason: null,
      },
      {
        id: 2,
        serviceOrderId: 1,
        decision: "REJECTED",
        decidedAt: "2026-03-06T09:00:00",
        decidedByUserId: 2,
        decidedByUserName: "João",
        totalAmount: 300,
        reason: "Mudou de ideia",
      },
    ];

    const root = await render("REJECTED");

    const rows = Array.from(root.querySelectorAll(".decisions-card tbody tr")).map((row) =>
      (row.textContent ?? "").replace(/\s+/g, " ").trim(),
    );
    expect(root.querySelector(".decisions-card")?.textContent).toContain("Histórico de decisões");
    expect(rows.length).toBe(2);
    expect(rows[0]).toContain("Aprovado");
    expect(rows[0]).toContain("Maria Operadora");
    expect(rows[0]).toContain("250,00");
    expect(rows[1]).toContain("Recusado");
    expect(rows[1]).toContain("Mudou de ideia");
  });

  it("should say that no decision was registered yet", async () => {
    const root = await render("QUOTE");

    expect(root.querySelector(".decisions-card")?.textContent).toContain("Nenhuma decisão registrada");
  });

  it("should open the rejection dialog with the optional reason field", async () => {
    const root = await render("QUOTE");

    Array.from(root.querySelectorAll("button"))
      .find((button) => (button.textContent ?? "").trim() === "Recusar orçamento")
      ?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const dialog = document.body.querySelector(".p-dialog");
    expect(dialog?.textContent).toContain("Motivo (opcional)");
    expect(dialog?.querySelector("textarea#rejectReason")?.getAttribute("maxlength")).toBe("255");
  });

  it("should feed the client autocomplete with the results of the API search", fakeAsync(() => {
    serviceOrderService.findById.and.returnValue(of({ id: 1, clientId: 5, vehicleId: 10, status: "OPEN", items: [] } as any));
    clientService.search.and.returnValue(of([{ id: 8, name: "Joana" }]));
    fixture = TestBed.createComponent(ServiceOrderFormComponent);
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    const autoComplete = fixture.debugElement.query(By.directive(AutoComplete)).componentInstance as AutoComplete;
    autoComplete.completeMethod.emit({ originalEvent: new Event("input"), query: "joa" });
    tick(300);
    fixture.detectChanges();

    expect(clientService.search).toHaveBeenCalledOnceWith("joa");
    expect(autoComplete.suggestions).toEqual([{ id: 8, name: "Joana" }]);
  }));

  it("should fill the part from the item dialog when Enter is pressed on the barcode field", async () => {
    productService.findByBarcode.and.returnValue(
      of({ id: 3, name: "Filtro de óleo", salePrice: 40, stockQuantity: 5, active: true }),
    );
    const root = await render("OPEN");
    fixture.componentInstance.openItemDialog();
    fixture.componentInstance.newItem.type = "PART";
    fixture.detectChanges();
    await fixture.whenStable();

    const input = root.ownerDocument.querySelector<HTMLInputElement>("#itemBarcode");
    expect(input).not.toBeNull();
    expect(root.ownerDocument.activeElement).toBe(input);
    input!.value = "7891234567890";
    input!.dispatchEvent(new Event("input"));
    input!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(productService.findByBarcode).toHaveBeenCalledOnceWith("7891234567890");
    expect(fixture.componentInstance.newItem.description).toBe("Filtro de óleo");
    expect(root.ownerDocument.querySelector<HTMLInputElement>("#itemDescription")?.value).toBe("Filtro de óleo");
  });

  it("should mark the order's inactive vehicle as inactive", async () => {
    vehicleService.findByClient.and.returnValue(
      of([{ id: 10, clientId: 5, licensePlate: "ABC1234", brand: "Honda", model: "CG 160", active: false }] as any),
    );

    const root = await render("OPEN");

    expect(root.querySelector("#vehicle")?.textContent).toContain("ABC1234 (inativo)");
  });

  it("should show the vehicle of an order whose vehicle was transferred", async () => {
    vehicleService.findByClient.and.returnValue(of([]));
    vehicleService.findById.and.returnValue(
      of({ id: 10, clientId: 8, licensePlate: "ABC1234", brand: "Honda", model: "CG 160", active: true } as any),
    );

    const root = await render("OPEN");

    expect(root.querySelector("#vehicle")?.textContent).toContain("ABC1234");
  });
});
