import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from "@angular/router";
import { NEVER, of, throwError } from "rxjs";
import { MessageService } from "primeng/api";
import { VehicleHistoryComponent } from "./vehicle-history.component";
import {
  ServiceOrder,
  ServiceOrderService,
} from "@core/services/service-order.service";
import { Vehicle, VehicleService } from "@core/services/vehicle.service";
import { Page } from "@shared/types/Page";

describe("VehicleHistoryComponent", () => {
  let fixture: ComponentFixture<VehicleHistoryComponent>;
  let component: VehicleHistoryComponent;
  let vehicleService: jasmine.SpyObj<VehicleService>;
  let serviceOrderService: jasmine.SpyObj<ServiceOrderService>;
  let messageService: MessageService;
  let router: Router;
  let routeParams: Record<string, string>;

  const vehicle: Vehicle = {
    id: 7,
    clientId: 3,
    clientName: "Carlos Almeida",
    licensePlate: "ABC1D23",
    brand: "Honda",
    model: "CG 160",
  };

  const completedOrder: ServiceOrder = {
    id: 12,
    clientId: 3,
    vehicleId: 7,
    status: "COMPLETED",
    entryMileage: 15000,
    totalAmount: 250,
    createdAt: "2024-05-10T10:30:00",
    items: [
      { id: 1, type: "SERVICE", description: "Troca de óleo", quantity: 1, unitPrice: 50 },
      { id: 2, type: "PART", description: "Filtro de óleo", quantity: 2, unitPrice: 100 },
    ],
  };

  const manyItemsOrder: ServiceOrder = {
    id: 9,
    clientId: 3,
    vehicleId: 7,
    status: "CANCELLED",
    totalAmount: 0,
    createdAt: "2024-01-02T08:00:00",
    items: [1, 2, 3, 4, 5].map((n) => ({
      id: n,
      type: "SERVICE" as const,
      description: `Serviço ${n}`,
      quantity: 1,
      unitPrice: 10,
    })),
  };

  const page = (content: ServiceOrder[], totalElements = content.length): Page<ServiceOrder> => ({
    content,
    totalElements,
    totalPages: 1,
    size: 10,
    number: 0,
  });

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;

  const create = (id: string | null = "7"): void => {
    routeParams = id ? { id } : {};
    fixture = TestBed.createComponent(VehicleHistoryComponent);
    component = fixture.componentInstance;
    messageService = fixture.debugElement.injector.get(MessageService);
    spyOn(messageService, "add");
    fixture.detectChanges();
  };

  beforeEach(async () => {
    vehicleService = jasmine.createSpyObj("VehicleService", ["findById"]);
    serviceOrderService = jasmine.createSpyObj("ServiceOrderService", ["findByVehicle"]);
    vehicleService.findById.and.returnValue(of(vehicle));
    serviceOrderService.findByVehicle.and.returnValue(of(page([completedOrder, manyItemsOrder])));

    await TestBed.configureTestingModule({
      imports: [VehicleHistoryComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { get paramMap() { return convertToParamMap(routeParams); } } },
        },
        { provide: VehicleService, useValue: vehicleService },
        { provide: ServiceOrderService, useValue: serviceOrderService },
      ],
    })
      .compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, "navigate").and.resolveTo(true);
  });

  it("loads the vehicle and its first page of orders", () => {
    create();

    expect(vehicleService.findById).toHaveBeenCalledWith(7);
    expect(serviceOrderService.findByVehicle).toHaveBeenCalledWith(7, 0, 10);
    expect(component.orders().length).toBe(2);
    expect(component.loading()).toBeFalse();
  });

  it("shows the vehicle identification in the header", () => {
    create();

    const summary = element().querySelector(".vehicle-summary");
    expect(summary?.textContent).toContain("ABC1D23");
    expect(summary?.textContent).toContain("Honda CG 160");
    expect(summary?.textContent).toContain("Carlos Almeida");
  });

  it("renders one row per order with date, status, mileage, items and total", () => {
    create();

    const rows = element().querySelectorAll("tbody tr");
    expect(rows.length).toBe(2);
    const first = rows[0].textContent ?? "";
    expect(first).toContain("10/05/2024 10:30");
    expect(first).toContain("#12");
    expect(first).toContain("Concluída");
    expect(first).toContain("15.000 km");
    expect(first).toContain("1x Troca de óleo");
    expect(first).toContain("2x Filtro de óleo");
    expect(first).toContain("R$\u00a0250,00");
  });

  it("keeps the order returned by the API", () => {
    create();

    const ids = Array.from(element().querySelectorAll("tbody tr .order-link")).map(
      (link) => link.textContent?.trim(),
    );
    expect(ids).toEqual(["#12", "#9"]);
  });

  it("links each row to its service order", () => {
    create();

    const links = Array.from(element().querySelectorAll<HTMLAnchorElement>("tbody tr a")).map(
      (anchor) => anchor.getAttribute("href"),
    );
    expect(links).toEqual([
      "/service-orders/12",
      "/service-orders/12",
      "/service-orders/9",
      "/service-orders/9",
    ]);
    expect(element().querySelector('a[aria-label="Abrir OS #12"]')).not.toBeNull();
  });

  it("summarizes orders with many items", () => {
    create();

    const second = element().querySelectorAll("tbody tr")[1];
    expect(second.querySelectorAll(".items-list li").length).toBe(4);
    expect(second.textContent).toContain("+ 2 item(ns)");
    expect(second.textContent).toContain("-");
    expect(second.querySelector(".items-list")?.getAttribute("title")).toContain("1x Serviço 5");
  });

  it("shows a placeholder when the order has no items or mileage", () => {
    serviceOrderService.findByVehicle.and.returnValue(
      of(page([{ id: 1, clientId: 3, vehicleId: 7, status: "OPEN", totalAmount: 0 }])),
    );
    create();

    const row = element().querySelector("tbody tr");
    expect(row?.textContent).toContain("Sem itens");
    expect(component.visibleItems({ id: 1, clientId: 3, vehicleId: 7 })).toEqual([]);
    expect(component.hiddenItemsCount({ id: 1, clientId: 3, vehicleId: 7 })).toBe(0);
  });

  it("shows the empty state when the vehicle has no orders", () => {
    serviceOrderService.findByVehicle.and.returnValue(of(page([])));
    create();

    expect(element().querySelector(".empty-state")?.textContent).toContain(
      "Nenhuma ordem de serviço registrada para este veículo",
    );
  });

  it("shows the loading state while the orders are being fetched", () => {
    serviceOrderService.findByVehicle.and.returnValue(NEVER);
    create();

    expect(component.loading()).toBeTrue();
    expect(element().querySelector(".p-datatable-loading-overlay")).not.toBeNull();
  });

  it("shows an error state with retry when the orders fail to load", () => {
    serviceOrderService.findByVehicle.and.returnValue(throwError(() => new Error("fail")));
    create();

    expect(component.failed()).toBeTrue();
    expect(element().querySelector("[role='alert']")?.textContent).toContain(
      "Não foi possível carregar o histórico do veículo",
    );
    expect(element().querySelector("table")).toBeNull();
  });

  it("retries the load when the retry button is clicked", () => {
    serviceOrderService.findByVehicle.and.returnValue(throwError(() => new Error("fail")));
    create();
    serviceOrderService.findByVehicle.and.returnValue(of(page([completedOrder])));

    element().querySelector<HTMLButtonElement>("[role='alert'] button")?.click();
    fixture.detectChanges();

    expect(component.failed()).toBeFalse();
    expect(component.orders().length).toBe(1);
    expect(element().querySelectorAll("tbody tr").length).toBe(1);
  });

  it("requests the chosen page", () => {
    create();
    serviceOrderService.findByVehicle.calls.reset();

    component.onPage({ first: 20, rows: 10 });

    expect(serviceOrderService.findByVehicle).toHaveBeenCalledWith(7, 2, 10);
    expect(component.first()).toBe(20);
  });

  it("defaults the page request to the first page", () => {
    create();
    serviceOrderService.findByVehicle.calls.reset();

    component.onPage({});

    expect(serviceOrderService.findByVehicle).toHaveBeenCalledWith(7, 0, 10);
  });

  it("redirects to the vehicle list when the vehicle does not exist", () => {
    vehicleService.findById.and.returnValue(throwError(() => new Error("404")));
    create();

    expect(messageService.add).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: "error", detail: "Veículo não encontrado" }),
    );
    expect(router.navigate).toHaveBeenCalledWith(["/vehicles"]);
  });

  it("redirects to the vehicle list when the route has no valid id", () => {
    create(null);

    expect(router.navigate).toHaveBeenCalledWith(["/vehicles"]);
    expect(serviceOrderService.findByVehicle).not.toHaveBeenCalled();
  });
});
