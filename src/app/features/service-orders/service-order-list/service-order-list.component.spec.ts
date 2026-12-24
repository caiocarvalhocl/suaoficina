import { ExportService } from "@core/services/export.service";
import { TestBed } from "@angular/core/testing";
import { Location } from "@angular/common";
import { provideLocationMocks } from "@angular/common/testing";
import { Router, provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { ConfirmationService, MessageService } from "primeng/api";
import { Observable, of, throwError } from "rxjs";

import { ServiceOrderListComponent } from "./service-order-list.component";
import {
  ServiceOrder,
  ServiceOrderQuery,
  ServiceOrderService,
} from "../../../core/services/service-order.service";
import { UserService } from "../../../core/services/user.service";
import { ClientService } from "../../../core/services/client.service";
import { VehicleService } from "../../../core/services/vehicle.service";
import { Product, ProductService } from "../../../core/services/product.service";
import { providePtBrLocale } from "../../../core/config/locale";
import { provideSignedInAs } from "@core/auth/permission.testing";
import { Page } from "@shared/types/Page";

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe("ServiceOrderListComponent", () => {
  let harness: RouterTestingHarness;
  let component: ServiceOrderListComponent;
  let router: Router;
  let serviceOrderService: jasmine.SpyObj<ServiceOrderService>;
  let confirmationService: jasmine.SpyObj<ConfirmationService>;
  let messageService: jasmine.SpyObj<MessageService>;
  let userService: jasmine.SpyObj<UserService>;
  let clientService: jasmine.SpyObj<ClientService>;
  let vehicleService: jasmine.SpyObj<VehicleService>;
  let productService: jasmine.SpyObj<ProductService>;

  const orders: ServiceOrder[] = [
    {
      id: 1,
      clientId: 1,
      clientName: "Carlos Almeida",
      vehicleId: 10,
      vehiclePlate: "ABC1D23",
      vehicleModel: "CG 160",
      status: "OPEN",
      totalAmount: 100,
      createdAt: "2026-12-01T10:00:00",
    },
    {
      id: 2,
      clientId: 2,
      clientName: "Mariana Souza",
      vehicleId: 20,
      vehiclePlate: "XYZ9K88",
      vehicleModel: "Fazer 250",
      status: "COMPLETED",
      totalAmount: 250,
      createdAt: "2026-12-02T10:00:00",
      completedAt: "2026-12-05T16:30:00",
    },
  ];

  const pageOf = (content: ServiceOrder[], totalElements = content.length): Page<ServiceOrder> => ({
    content,
    totalElements,
    totalPages: Math.max(Math.ceil(totalElements / 20), 1),
    size: 20,
    number: 0,
  });

  const lastQuery = (): ServiceOrderQuery => serviceOrderService.findAll.calls.mostRecent().args[0] as ServiceOrderQuery;
  const view = (): HTMLElement => harness.routeNativeElement as HTMLElement;
  const settle = async (): Promise<void> => {
    harness.detectChanges();
    await flush();
    harness.detectChanges();
  };

  const open = async (url = "/service-orders"): Promise<void> => {
    harness = await RouterTestingHarness.create();
    component = await harness.navigateByUrl(url, ServiceOrderListComponent);
    await settle();
  };

  const chipLabels = (): string[] =>
    Array.from(view().querySelectorAll(".chip-label")).map((label) => label.textContent?.trim() ?? "");

  const removeChip = async (label: string): Promise<void> => {
    const chip = Array.from(view().querySelectorAll(".filter-chip")).find((item) =>
      item.querySelector(".chip-label")?.textContent?.includes(label),
    );
    (chip?.querySelector(".chip-remove") as HTMLButtonElement).click();
    await settle();
  };

  beforeEach(() => {
    serviceOrderService = jasmine.createSpyObj("ServiceOrderService", ["findAll", "changeStatus"]);
    serviceOrderService.findAll.and.callFake(() => of(pageOf(orders)));
    userService = jasmine.createSpyObj("UserService", ["findMechanics"]);
    userService.findMechanics.and.returnValue(
      of([
        { id: 3, name: "Marcos" },
        { id: 4, name: "Nilton" },
      ]),
    );
    clientService = jasmine.createSpyObj("ClientService", ["search", "findById"]);
    clientService.search.and.returnValue(of([{ id: 1, name: "Carlos Almeida" }]));
    clientService.findById.and.callFake((id) => of({ id, name: "Carlos Almeida" }));
    vehicleService = jasmine.createSpyObj("VehicleService", ["search", "findById"]);
    vehicleService.search.and.returnValue(of([]));
    vehicleService.findById.and.callFake((id) =>
      of({ id, clientId: 1, licensePlate: "ABC1D23", brand: "Honda", model: "CG 160" }),
    );
    productService = jasmine.createSpyObj("ProductService", ["search", "findById"]);
    productService.search.and.returnValue(of([]));
    productService.findById.and.callFake((id) =>
      of({ id, name: "Óleo Motul 10W40 1L" } as Product),
    );

    TestBed.configureTestingModule({
      providers: [
        provideSignedInAs("ADMIN"),
        provideRouter([{ path: "service-orders", component: ServiceOrderListComponent }]),
        provideLocationMocks(),
        provideNoopAnimations(),
        providePtBrLocale(),
        { provide: UserService, useValue: userService },
        { provide: ServiceOrderService, useValue: serviceOrderService },
        { provide: ClientService, useValue: clientService },
        { provide: VehicleService, useValue: vehicleService },
        { provide: ProductService, useValue: productService },
        ConfirmationService,
        MessageService,
      ],
    });
    TestBed.overrideComponent(ServiceOrderListComponent, { set: { providers: [] } });
    router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
    const realConfirmation = TestBed.inject(ConfirmationService);
    const realMessages = TestBed.inject(MessageService);
    spyOn(realConfirmation, "confirm");
    spyOn(realMessages, "add");
    confirmationService = realConfirmation as jasmine.SpyObj<ConfirmationService>;
    messageService = realMessages as jasmine.SpyObj<MessageService>;
  });

  it("shows the addendum badge only for orders with pending items", async () => {
    serviceOrderService.findAll.and.returnValue(of(pageOf([{ ...orders[0], hasPendingAddendum: true }, orders[1]])));
    await open();
    const rows = Array.from(view().querySelectorAll("tbody tr"));
    expect(rows[0].textContent).toContain("Aditivo pendente");
    expect(rows[1].textContent).not.toContain("Aditivo pendente");
  });

  describe("board view", () => {
    it("restores the board from the URL and shares the existing filters", async () => {
      await open("/service-orders?view=board&status=COMPLETED&search=cg");
      expect(component.isBoard()).toBeTrue();
      expect(view().querySelector("app-service-order-board")).not.toBeNull();
      expect(view().querySelector("p-table")).toBeNull();
      expect(lastQuery().status).toBe("COMPLETED");
      expect(lastQuery().search).toBe("cg");
      component.clearFilters();
      await settle();
      expect(router.url).toBe("/service-orders?view=board");
      expect(component.isBoard()).toBeTrue();
      component.showAllCompleted();
      await settle();
      expect(router.url).toBe("/service-orders?status=COMPLETED");
      expect(component.isBoard()).toBeFalse();
      expect(lastQuery().completedFrom).toBeNull();
    });

    it("switches views while keeping the filters", async () => {
      await open("/service-orders?search=cg");
      expect(component.isBoard()).toBeFalse();
      component.setView(true);
      await settle();
      expect(router.url).toContain("view=board");
      expect(lastQuery().search).toBe("cg");
      component.setView(false);
      await settle();
      expect(router.url).toBe("/service-orders?search=cg");
    });
  });

  describe("loading", () => {
    it("loads the first page with the default sort and no filters", async () => {
      await open();
      expect(serviceOrderService.findAll).toHaveBeenCalledTimes(1);
      expect(lastQuery()).toEqual({
        search: null,
        status: null,
        paymentStatus: null,
        responsibleId: null,
        cancellationRequested: null,
        clientId: null,
        vehicleId: null,
        productId: null,
        createdFrom: null,
        createdTo: null,
        completedFrom: null,
        completedTo: null,
        expectedFrom: null,
        expectedTo: null,
        page: 0,
        size: 20,
        sort: { field: "createdAt", direction: "desc" },
      });
      expect(component.orders().length).toBe(2);
      expect(component.totalRecords()).toBe(2);
      expect(component.loading()).toBeFalse();
      expect(view().querySelector(".active-filters")).toBeNull();
    });

    it("shows an error toast when loading fails", async () => {
      serviceOrderService.findAll.and.returnValue(throwError(() => new Error("boom")));
      await open();
      expect(component.loading()).toBeFalse();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: "error" }));
    });

    it("loads the mechanics for the responsible filter", async () => {
      await open();
      expect(component.responsibleOptions()).toEqual([
        { label: "Todos os responsáveis", value: null },
        { label: "Marcos", value: 3 },
        { label: "Nilton", value: 4 },
      ]);
    });

    it("keeps only the all option when the mechanics cannot be loaded", async () => {
      userService.findMechanics.and.returnValue(throwError(() => new Error("boom")));
      await open();
      expect(component.responsibleOptions()).toEqual([{ label: "Todos os responsáveis", value: null }]);
      expect(component.orders().length).toBe(2);
    });

    it("goes to the last page when the requested one is past the end", async () => {
      serviceOrderService.findAll.and.callFake((query) =>
        of(
          (query as ServiceOrderQuery).page === 5
            ? { content: [], totalElements: 45, totalPages: 3, size: 20, number: 5 }
            : pageOf(orders, 45),
        ),
      );
      await open("/service-orders?page=5");
      await settle();
      expect(router.url).toBe("/service-orders?page=2");
      expect(lastQuery().page).toBe(2);
    });
  });

  describe("restoring from the URL", () => {
    const url =
      "/service-orders?search=cg&status=COMPLETED&paymentStatus=PARTIAL&responsibleId=4&cancellationRequested=true" +
      "&clientId=1&vehicleId=10&productId=3&createdFrom=2026-12-01&createdTo=2026-12-20" +
      "&completedFrom=2026-12-05&completedTo=2026-12-31&page=2&sort=client.name,desc";

    it("sends every filter, the page and the sort to the API", async () => {
      serviceOrderService.findAll.and.callFake(() => of(pageOf(orders, 45)));
      await open(url);
      expect(lastQuery()).toEqual({
        search: "cg",
        status: "COMPLETED",
        paymentStatus: "PARTIAL",
        responsibleId: 4,
        cancellationRequested: true,
        clientId: 1,
        vehicleId: 10,
        productId: 3,
        createdFrom: "2026-12-01",
        createdTo: "2026-12-20",
        completedFrom: "2026-12-05",
        completedTo: "2026-12-31",
        expectedFrom: null,
        expectedTo: null,
        page: 2,
        size: 20,
        sort: { field: "client.name", direction: "desc" },
      });
    });

    it("summarizes the filters as chips with human labels", async () => {
      await open(url);
      expect(chipLabels()).toEqual([
        'Busca: cg',
        "Status: Concluída",
        "Pagamento: Parcial",
        "Responsável: Nilton",
        "Cancelamento: Solicitado",
        "Abertura: 01/12/2026 – 20/12/2026",
        "Conclusão: 05/12/2026 – 31/12/2026",
        "Cliente: Carlos Almeida",
        "Veículo: ABC1D23 – Honda CG 160",
        "Produto: Óleo Motul 10W40 1L",
      ]);
    });

    it("looks up the names of the client, vehicle and product from their ids", async () => {
      await open(url);
      expect(clientService.findById).toHaveBeenCalledWith(1);
      expect(vehicleService.findById).toHaveBeenCalledWith(10);
      expect(productService.findById).toHaveBeenCalledWith(3);
    });

    it("keeps the id as label when the entity cannot be found", async () => {
      clientService.findById.and.returnValue(throwError(() => new Error("not found")));
      await open("/service-orders?clientId=77");
      expect(chipLabels()).toEqual(["Cliente: #77"]);
    });

    it("shows the search text and the open advanced panel", async () => {
      await open(url);
      expect((view().querySelector("input.search-input") as HTMLInputElement).value).toBe("cg");
      expect(view().querySelector(".filter-button")?.getAttribute("aria-expanded")).toBe("true");
      expect(view().querySelector(".filter-button")?.getAttribute("aria-label")).toBe("Filtros (9 ativos)");
    });

    it("shows the page and the sorted column", async () => {
      serviceOrderService.findAll.and.callFake(() => of(pageOf(orders, 45)));
      await open(url);
      expect(component.first()).toBe(40);
      const sorted = Array.from(view().querySelectorAll("th")).find(
        (th) => th.getAttribute("aria-sort") === "descending",
      );
      expect(sorted?.textContent).toContain("Cliente");
    });

    it("ignores invalid values", async () => {
      await open("/service-orders?status=NOPE&clientId=abc&createdFrom=2026-99-01&sort=password,asc&page=-2");
      expect(lastQuery().status).toBeNull();
      expect(lastQuery().clientId).toBeNull();
      expect(lastQuery().createdFrom).toBeNull();
      expect(lastQuery().page).toBe(0);
      expect(lastQuery().sort).toEqual({ field: "createdAt", direction: "desc" });
      expect(chipLabels()).toEqual([]);
    });

    it("drops a period whose start is after its end", async () => {
      await open("/service-orders?createdFrom=2026-12-20&createdTo=2026-12-01&completedFrom=2026-12-01");
      expect(lastQuery().createdFrom).toBeNull();
      expect(lastQuery().createdTo).toBeNull();
      expect(chipLabels()).toEqual(["Conclusão: a partir de 01/12/2026"]);
    });
  });

  describe("changing filters", () => {
    it("filters by the chosen status and goes back to the first page", async () => {
      serviceOrderService.findAll.and.callFake(() => of(pageOf(orders, 45)));
      await open("/service-orders?page=2");
      component.onFilter({ search: "", active: "QUOTE" });
      await settle();
      expect(router.url).toBe("/service-orders?status=QUOTE");
      expect(lastQuery().status).toBe("QUOTE");
      expect(lastQuery().page).toBe(0);
      expect(chipLabels()).toEqual(["Status: Orçamento"]);
    });

    it("combines the search, status and payment status", async () => {
      await open();
      component.onFilter({ search: " honda ", active: "COMPLETED", secondary: "PAID" });
      await settle();
      expect(router.url).toBe("/service-orders?search=honda&status=COMPLETED&paymentStatus=PAID");
      expect(lastQuery()).toEqual(
        jasmine.objectContaining({ search: "honda", status: "COMPLETED", paymentStatus: "PAID" }),
      );
    });

    it("searches after the user stops typing", async () => {
      await open();
      const input = view().querySelector("input.search-input") as HTMLInputElement;
      input.value = "honda";
      input.dispatchEvent(new Event("input"));
      await flush();
      expect(serviceOrderService.findAll).toHaveBeenCalledTimes(1);
      await new Promise((resolve) => setTimeout(resolve, 600));
      await settle();
      expect(router.url).toBe("/service-orders?search=honda");
      expect(lastQuery().search).toBe("honda");
      expect(serviceOrderService.findAll).toHaveBeenCalledTimes(2);
    });

    it("filters by the responsible", async () => {
      await open();
      component.onResponsibleChange(4);
      await settle();
      expect(lastQuery().responsibleId).toBe(4);
      expect(chipLabels()).toEqual(["Responsável: Nilton"]);
    });

    it("filters the pending cancellation requests and the orders without one", async () => {
      await open();
      component.onCancellationChange(true);
      await settle();
      expect(lastQuery().cancellationRequested).toBeTrue();
      component.onCancellationChange(false);
      await settle();
      expect(lastQuery().cancellationRequested).toBeFalse();
      expect(chipLabels()).toEqual(["Cancelamento: Sem solicitação pendente"]);
    });

    it("filters by the opening and the completion periods", async () => {
      await open();
      component.onCreatedPeriodChange({ from: "2026-12-01", to: "2026-12-20" });
      await settle();
      component.onCompletedPeriodChange({ from: "2026-12-10", to: null });
      await settle();
      expect(router.url).toBe(
        "/service-orders?createdFrom=2026-12-01&createdTo=2026-12-20&completedFrom=2026-12-10",
      );
      expect(lastQuery()).toEqual(
        jasmine.objectContaining({
          createdFrom: "2026-12-01",
          createdTo: "2026-12-20",
          completedFrom: "2026-12-10",
          completedTo: null,
        }),
      );
      expect(chipLabels()).toEqual([
        "Abertura: 01/12/2026 – 20/12/2026",
        "Conclusão: a partir de 10/12/2026",
      ]);
    });

    it("restores, updates and clears the expected delivery period", async () => {
      await open("/service-orders?expectedFrom=2026-12-01&expectedTo=2026-12-20&sort=expectedDeliveryAt,asc");
      expect(lastQuery()).toEqual(jasmine.objectContaining({
        expectedFrom: "2026-12-01", expectedTo: "2026-12-20",
        sort: { field: "expectedDeliveryAt", direction: "asc" },
      }));
      expect(chipLabels()[0]).toContain("Previsão de entrega");
      component.onExpectedPeriodChange({ from: "2026-12-10", to: null });
      await settle();
      expect(lastQuery().expectedFrom).toBe("2026-12-10");
      component.removeChip(component.chips()[0]);
      await settle();
      expect(lastQuery().expectedFrom).toBeNull();
      expect(lastQuery().expectedTo).toBeNull();
    });

    it("filters by client, vehicle and product", async () => {
      await open();
      component.onClientChange({ id: 1, label: "Carlos Almeida", data: { id: 1, name: "Carlos Almeida" } });
      await settle();
      component.onVehicleChange({
        id: 10,
        label: "ABC1D23 – Honda CG 160",
        data: { id: 10, clientId: 1, licensePlate: "ABC1D23", brand: "Honda", model: "CG 160" },
      });
      await settle();
      component.onProductChange({ id: 3, label: "Óleo Motul 10W40 1L" });
      await settle();
      expect(lastQuery()).toEqual(jasmine.objectContaining({ clientId: 1, vehicleId: 10, productId: 3 }));
      expect(chipLabels()).toEqual([
        "Cliente: Carlos Almeida",
        "Veículo: ABC1D23 – Honda CG 160",
        "Produto: Óleo Motul 10W40 1L",
      ]);
      expect(clientService.findById).not.toHaveBeenCalled();
    });

    it("scopes the vehicle lookup to the selected client", async () => {
      await open("/service-orders?clientId=1");
      component.searchVehicles("abc").subscribe();
      expect(vehicleService.search).toHaveBeenCalledWith("abc", 1);
    });

    it("looks for any vehicle when there is no client", async () => {
      await open();
      component.searchVehicles("abc").subscribe();
      expect(vehicleService.search).toHaveBeenCalledWith("abc", null);
    });

    it("looks up clients and products including the inactive ones", async () => {
      await open();
      component.searchClients("car").subscribe();
      component.searchProducts("oleo").subscribe();
      expect(clientService.search).toHaveBeenCalledWith("car", true);
      expect(productService.search).toHaveBeenCalledWith("oleo", true);
    });

    it("maps the lookup results to options", async () => {
      await open();
      let options: unknown;
      (component.searchClients("car") as Observable<unknown>).subscribe((result) => (options = result));
      expect(options).toEqual([
        { id: 1, label: "Carlos Almeida", data: { id: 1, name: "Carlos Almeida" } },
      ]);
    });

    it("drops the vehicle that belongs to another client", async () => {
      await open("/service-orders?clientId=1&vehicleId=10");
      component.onClientChange({ id: 2, label: "Mariana Souza" });
      await settle();
      expect(router.url).toBe("/service-orders?clientId=2");
      expect(lastQuery().vehicleId).toBeNull();
    });

    it("keeps the vehicle of the same client", async () => {
      await open("/service-orders?vehicleId=10");
      component.onClientChange({ id: 1, label: "Carlos Almeida" });
      await settle();
      expect(lastQuery()).toEqual(jasmine.objectContaining({ clientId: 1, vehicleId: 10 }));
    });

    it("keeps the vehicle when the client is cleared", async () => {
      await open("/service-orders?clientId=1&vehicleId=10");
      component.onClientChange(null);
      await settle();
      expect(lastQuery()).toEqual(jasmine.objectContaining({ clientId: null, vehicleId: 10 }));
    });
  });

  describe("active filter chips", () => {
    it("removes a single filter and reloads", async () => {
      await open("/service-orders?status=OPEN&clientId=1&page=1");
      await removeChip("Status");
      expect(router.url).toBe("/service-orders?clientId=1");
      expect(lastQuery().status).toBeNull();
      expect(lastQuery().clientId).toBe(1);
      expect(lastQuery().page).toBe(0);
    });

    it("removes both ends of a period with its chip", async () => {
      await open("/service-orders?createdFrom=2026-12-01&createdTo=2026-12-20");
      await removeChip("Abertura");
      expect(router.url).toBe("/service-orders");
      expect(chipLabels()).toEqual([]);
    });

    it("empties the search box when the search chip is removed", async () => {
      await open("/service-orders?search=cg");
      await removeChip("Busca");
      expect((view().querySelector("input.search-input") as HTMLInputElement).value).toBe("");
      expect(lastQuery().search).toBeNull();
    });

    it("clears every filter but keeps the sort", async () => {
      await open("/service-orders?status=OPEN&clientId=1&createdFrom=2026-12-01&sort=totalAmount,asc");
      (view().querySelector(".clear-all") as HTMLButtonElement).click();
      await settle();
      expect(router.url).toBe("/service-orders?sort=totalAmount,asc");
      expect(chipLabels()).toEqual([]);
      expect(lastQuery().status).toBeNull();
      expect(lastQuery().sort).toEqual({ field: "totalAmount", direction: "asc" });
    });
  });

  describe("sorting", () => {
    const header = (text: string): HTMLElement =>
      Array.from(view().querySelectorAll<HTMLElement>("th")).find((th) =>
        th.textContent?.trim().startsWith(text),
      ) as HTMLElement;

    it("sorts on the server when a sortable header is clicked", async () => {
      await open();
      header("Cliente").click();
      await settle();
      expect(router.url).toBe("/service-orders?sort=client.name,asc");
      expect(lastQuery().sort).toEqual({ field: "client.name", direction: "asc" });
      expect(lastQuery().page).toBe(0);
      expect(header("Cliente").getAttribute("aria-sort")).toBe("ascending");
    });

    it("inverts the direction on the second click", async () => {
      await open("/service-orders?sort=client.name,asc");
      header("Cliente").click();
      await settle();
      expect(router.url).toBe("/service-orders?sort=client.name,desc");
      expect(lastQuery().sort).toEqual({ field: "client.name", direction: "desc" });
    });

    it("keeps the filters when sorting", async () => {
      await open("/service-orders?status=OPEN");
      header("Total").click();
      await settle();
      expect(router.url).toBe("/service-orders?status=OPEN&sort=totalAmount,asc");
    });

    it("makes only the columns of the whitelist sortable", async () => {
      await open();
      const sortable = Array.from(view().querySelectorAll("th"))
        .filter((th) => th.hasAttribute("aria-sort"))
        .map((th) => th.textContent?.trim().replace(/\s+/g, " "));
      expect(sortable).toEqual(["OS", "Cliente", "Veículo", "Responsável", "Status", "Total", "Abertura", "Previsão de entrega", "Conclusão"]);
      expect(view().querySelectorAll("th").length).toBe(11);
    });

    it("shows the default sort on the opening column", async () => {
      await open();
      expect(header("Abertura").getAttribute("aria-sort")).toBe("descending");
    });
  });

  describe("paging", () => {
    it("moves to the next page through the URL", async () => {
      serviceOrderService.findAll.and.callFake(() => of(pageOf(orders, 45)));
      await open();
      (view().querySelector(".p-paginator-next") as HTMLButtonElement).click();
      await settle();
      expect(router.url).toBe("/service-orders?page=1");
      expect(lastQuery().page).toBe(1);
    });

    it("does not request the list twice for one change", async () => {
      await open();
      component.onFilter({ search: "", active: "OPEN" });
      await settle();
      expect(serviceOrderService.findAll).toHaveBeenCalledTimes(2);
    });
  });

  describe("browser history", () => {
    it("restores the previous filters on back and the next ones on forward", async () => {
      await open();
      component.onFilter({ search: "", active: "OPEN" });
      await settle();
      component.onFilter({ search: "", active: "COMPLETED" });
      await settle();
      const location = TestBed.inject(Location);

      location.back();
      await settle();
      expect(lastQuery().status).toBe("OPEN");
      expect(chipLabels()).toEqual(["Status: Aberta"]);

      location.back();
      await settle();
      expect(lastQuery().status).toBeNull();
      expect(chipLabels()).toEqual([]);

      location.forward();
      await settle();
      expect(lastQuery().status).toBe("OPEN");
    });
  });

  describe("cancelling an order", () => {
    it("cancels through the service after confirmation and reloads the current page", async () => {
      confirmationService.confirm.and.callFake((config) => {
        config.accept?.();
        return confirmationService;
      });
      serviceOrderService.changeStatus.and.returnValue(of({ id: 1, status: "CANCELLED" } as ServiceOrder));
      await open("/service-orders?status=OPEN");
      serviceOrderService.findAll.calls.reset();

      component.confirmCancel(orders[0]);
      await settle();

      expect(serviceOrderService.changeStatus).toHaveBeenCalledWith(1, "CANCELLED");
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: "success" }));
      expect(serviceOrderService.findAll).toHaveBeenCalledTimes(1);
      expect(lastQuery().status).toBe("OPEN");
    });

    it("reports a failure to cancel", async () => {
      confirmationService.confirm.and.callFake((config) => {
        config.accept?.();
        return confirmationService;
      });
      serviceOrderService.changeStatus.and.returnValue(
        throwError(() => ({ error: { message: "Não pode" } })),
      );
      await open();
      component.confirmCancel(orders[0]);
      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: "error", detail: "Não pode" }),
      );
    });

    it("only offers cancelling while the order is not finished", async () => {
      await open();
      expect(component.canCancel({ status: "OPEN" } as ServiceOrder)).toBeTrue();
      expect(component.canCancel({ status: "QUOTE" } as ServiceOrder)).toBeTrue();
      expect(component.canCancel({ status: "COMPLETED" } as ServiceOrder)).toBeFalse();
      expect(component.canCancel({ status: "CANCELLED" } as ServiceOrder)).toBeFalse();
      expect(component.canCancel({ status: "REJECTED" } as ServiceOrder)).toBeFalse();
    });
  });

  describe("presentation", () => {
    it("offers every status, including quotes and rejected orders", async () => {
      await open();
      expect(component.statusOptions.find((o) => o.value === "QUOTE")?.label).toBe("Orçamentos");
      expect(component.statusOptions.find((o) => o.value === "REJECTED")?.label).toBe("Recusadas");
    });

    it("offers every payment status", async () => {
      await open();
      expect(component.paymentStatusOptions.map((o) => o.value)).toEqual([null, "UNPAID", "PARTIAL", "PAID"]);
    });

    it("offers the cancellation request filter", async () => {
      await open();
      expect(component.cancellationOptions.map((option) => option.value)).toEqual([null, true, false]);
    });

    it("maps status labels and severities", async () => {
      await open();
      expect(component.getStatusLabel("IN_PROGRESS")).toBe("Em Andamento");
      expect(component.getStatusLabel("QUOTE")).toBe("Orçamento");
      expect(component.getStatusLabel("REJECTED")).toBe("Recusada");
      expect(component.getStatusSeverity("OPEN")).toBe("info");
      expect(component.getStatusSeverity("CANCELLED")).toBe("danger");
      expect(component.getStatusSeverity("QUOTE")).toBe("secondary");
    });

    it("shows the completion date only on completed orders", async () => {
      await open();
      const rows = Array.from(view().querySelectorAll("tbody tr"));
      expect(rows[0].querySelectorAll("td")[9].textContent?.trim()).toBe("—");
      expect(rows[1].querySelectorAll("td")[9].textContent?.trim()).toBe("05/12/2026 16:30");
    });

    it("labels the filters of the advanced panel", async () => {
      await open();
      const labels = Array.from(view().querySelectorAll(".panel-body legend, .panel-body label")).map((el) =>
        el.textContent?.trim(),
      );
      expect(labels).toEqual(
        jasmine.arrayContaining([
          "Data de abertura",
          "Data de conclusão",
          "Cliente",
          "Veículo",
          "Produto utilizado",
          "Responsável",
          "Solicitação de cancelamento",
        ]),
      );
    });

    it("shows the empty state", async () => {
      serviceOrderService.findAll.and.callFake(() => of(pageOf([])));
      await open();
      expect(view().querySelector(".empty-state")?.textContent).toContain("Nenhuma ordem de serviço encontrada");
    });
  });
  it("exports with the current filters and pagination independent of the visible page", async () => {
    await open("/service-orders?search=teste");
    const exporter = spyOn(TestBed.inject(ExportService), "export").and.returnValue(of({ count: 0, done: true, warning: "" }));
    harness.routeNativeElement?.querySelector<HTMLButtonElement>("app-export-button button")?.click();
    expect(exporter).toHaveBeenCalled();
    exporter.calls.mostRecent().args[1](0, 100).subscribe();
    expect(serviceOrderService.findAll).toHaveBeenCalledWith(jasmine.objectContaining({ search: "teste", page: 0, size: 100 }));
  });
});
