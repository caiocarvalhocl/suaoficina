import { ExportService } from "@core/services/export.service";
import { TestBed } from "@angular/core/testing";
import { Location } from "@angular/common";
import { provideLocationMocks } from "@angular/common/testing";
import { Router, provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { ConfirmationService, MessageService } from "primeng/api";
import { Observable, of, throwError } from "rxjs";

import { VehicleListComponent } from "./vehicle-list.component";
import { Vehicle, VehicleQuery, VehicleService } from "../../../core/services/vehicle.service";
import { ClientService } from "../../../core/services/client.service";
import { providePtBrLocale } from "../../../core/config/locale";
import { provideSignedInAs } from "@core/auth/permission.testing";
import { Page } from "@shared/types/Page";

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe("VehicleListComponent", () => {
  let harness: RouterTestingHarness;
  let component: VehicleListComponent;
  let router: Router;
  let vehicleService: jasmine.SpyObj<VehicleService>;
  let clientService: jasmine.SpyObj<ClientService>;
  let confirmationService: jasmine.SpyObj<ConfirmationService>;
  let messageService: jasmine.SpyObj<MessageService>;

  const vehicles: Vehicle[] = [
    {
      id: 5,
      clientId: 1,
      clientName: "Carlos Almeida",
      licensePlate: "ABC1D23",
      brand: "Honda",
      model: "CG 160",
      year: "2022",
      color: "Vermelha",
      active: true,
      createdAt: "2026-03-10T09:00:00",
    },
    { id: 6, clientId: 2, clientName: "Mariana Souza", licensePlate: "XYZ9K88", brand: "Yamaha", model: "Fazer", active: false },
  ];

  const pageOf = (content: Vehicle[], totalElements = content.length): Page<Vehicle> => ({
    content,
    totalElements,
    totalPages: Math.max(Math.ceil(totalElements / 20), 1),
    size: 20,
    number: 0,
  });

  const lastQuery = (): VehicleQuery => vehicleService.findAll.calls.mostRecent().args[0] as VehicleQuery;
  const view = (): HTMLElement => harness.routeNativeElement as HTMLElement;
  const settle = async (): Promise<void> => {
    harness.detectChanges();
    await flush();
    harness.detectChanges();
  };

  const open = async (url = "/vehicles"): Promise<void> => {
    harness = await RouterTestingHarness.create();
    component = await harness.navigateByUrl(url, VehicleListComponent);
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

  const header = (text: string): HTMLElement =>
    Array.from(view().querySelectorAll<HTMLElement>("th")).find((th) =>
      th.textContent?.trim().startsWith(text),
    ) as HTMLElement;

  const field = (id: string): HTMLInputElement => view().querySelector(`#${id}`) as HTMLInputElement;

  const type = async (id: string, text: string): Promise<void> => {
    field(id).value = text;
    field(id).dispatchEvent(new Event("input"));
    await new Promise((resolve) => setTimeout(resolve, 600));
    await settle();
  };

  beforeEach(() => {
    vehicleService = jasmine.createSpyObj("VehicleService", ["findAll", "toggleStatus", "delete"]);
    vehicleService.findAll.and.callFake(() => of(pageOf(vehicles)));
    vehicleService.toggleStatus.and.returnValue(of({} as Vehicle));
    clientService = jasmine.createSpyObj("ClientService", ["search", "findById"]);
    clientService.search.and.returnValue(of([{ id: 1, name: "Carlos Almeida" }]));
    clientService.findById.and.callFake((id) => of({ id, name: "Carlos Almeida" }));

    TestBed.configureTestingModule({
      providers: [
        provideSignedInAs("ADMIN"),
        provideRouter([{ path: "vehicles", component: VehicleListComponent }]),
        provideLocationMocks(),
        provideNoopAnimations(),
        providePtBrLocale(),
        { provide: VehicleService, useValue: vehicleService },
        { provide: ClientService, useValue: clientService },
        ConfirmationService,
        MessageService,
      ],
    });
    TestBed.overrideComponent(VehicleListComponent, { set: { providers: [] } });
    router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
    const realConfirmation = TestBed.inject(ConfirmationService);
    const realMessages = TestBed.inject(MessageService);
    spyOn(realConfirmation, "confirm");
    spyOn(realMessages, "add");
    confirmationService = realConfirmation as jasmine.SpyObj<ConfirmationService>;
    messageService = realMessages as jasmine.SpyObj<MessageService>;
  });

  describe("loading", () => {
    it("loads the first page sorted by plate with no filters", async () => {
      await open();
      expect(vehicleService.findAll).toHaveBeenCalledTimes(1);
      expect(lastQuery()).toEqual({
        search: null,
        active: null,
        clientId: null,
        brand: null,
        model: null,
        year: null,
        createdFrom: null,
        createdTo: null,
        page: 0,
        size: 20,
        sort: { field: "licensePlate", direction: "asc" },
      });
      expect(component.vehicles().length).toBe(2);
      expect(component.totalRecords()).toBe(2);
      expect(component.loading()).toBeFalse();
      expect(view().querySelector(".active-filters")).toBeNull();
    });

    it("shows an error toast when loading fails", async () => {
      vehicleService.findAll.and.returnValue(throwError(() => new Error("boom")));
      await open();
      expect(component.loading()).toBeFalse();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: "error" }));
    });

    it("goes to the last page when the requested one is past the end", async () => {
      vehicleService.findAll.and.callFake((query) =>
        of(
          (query as VehicleQuery).page === 5
            ? { content: [], totalElements: 45, totalPages: 3, size: 20, number: 5 }
            : pageOf(vehicles, 45),
        ),
      );
      await open("/vehicles?page=5");
      await settle();
      expect(router.url).toBe("/vehicles?page=2");
      expect(lastQuery().page).toBe(2);
    });

    it("shows the data of each vehicle", async () => {
      await open();
      const cells = Array.from(view().querySelectorAll("tbody tr")[0].querySelectorAll("td")).map((cell) =>
        cell.textContent?.trim().replace(/\s+/g, " "),
      );
      expect(cells.slice(0, 8)).toEqual([
        "ABC1D23",
        "Honda",
        "CG 160",
        "2022",
        "Vermelha",
        "Carlos Almeida",
        "Ativo",
        "10/03/2026",
      ]);
    });

    it("shows dashes for the data that is missing", async () => {
      await open();
      const cells = view().querySelectorAll("tbody tr")[1].querySelectorAll("td");
      expect(cells[3].textContent?.trim()).toBe("-");
      expect(cells[4].textContent?.trim()).toBe("-");
      expect(cells[7].textContent?.trim()).toBe("-");
    });

    it("links every vehicle to its service history", async () => {
      await open();
      const links = Array.from(
        view().querySelectorAll<HTMLAnchorElement>('a[aria-label="Histórico de atendimentos"]'),
      ).map((link) => link.getAttribute("href"));
      expect(links).toEqual(["/vehicles/5/history", "/vehicles/6/history"]);
    });

    it("shows the empty state", async () => {
      vehicleService.findAll.and.callFake(() => of(pageOf([])));
      await open();
      expect(view().querySelector(".empty-state")?.textContent).toContain("Nenhum veículo encontrado");
    });
  });

  describe("restoring from the URL", () => {
    const url =
      "/vehicles?search=abc&active=true&clientId=1&brand=hon&model=cg&year=2022" +
      "&createdFrom=2026-01-01&createdTo=2026-03-31&page=2&sort=client.name,desc";

    it("sends every filter, the page and the sort to the API", async () => {
      vehicleService.findAll.and.callFake(() => of(pageOf(vehicles, 45)));
      await open(url);
      expect(lastQuery()).toEqual({
        search: "abc",
        active: true,
        clientId: 1,
        brand: "hon",
        model: "cg",
        year: "2022",
        createdFrom: "2026-01-01",
        createdTo: "2026-03-31",
        page: 2,
        size: 20,
        sort: { field: "client.name", direction: "desc" },
      });
    });

    it("summarizes the filters as chips with human labels", async () => {
      await open(url);
      expect(chipLabels()).toEqual([
        "Busca: abc",
        "Status: Ativo",
        "Cliente: Carlos Almeida",
        "Marca: hon",
        "Modelo: cg",
        "Ano: 2022",
        "Cadastro: 01/01/2026 – 31/03/2026",
      ]);
    });

    it("looks up the name of the owner from the id", async () => {
      await open(url);
      expect(clientService.findById).toHaveBeenCalledWith(1);
    });

    it("keeps the id as label when the owner cannot be found", async () => {
      clientService.findById.and.returnValue(throwError(() => new Error("not found")));
      await open("/vehicles?clientId=77");
      expect(chipLabels()).toEqual(["Cliente: #77"]);
    });

    it("shows the text filters in their fields and the open advanced panel", async () => {
      await open(url);
      expect((view().querySelector("input.search-input") as HTMLInputElement).value).toBe("abc");
      expect(field("brand-filter").value).toBe("hon");
      expect(field("model-filter").value).toBe("cg");
      expect(field("year-filter").value).toBe("2022");
      expect(view().querySelector(".filter-button")?.getAttribute("aria-expanded")).toBe("true");
      expect(view().querySelector(".filter-button")?.getAttribute("aria-label")).toBe("Filtros (6 ativos)");
    });

    it("shows the page and the sorted column", async () => {
      vehicleService.findAll.and.callFake(() => of(pageOf(vehicles, 45)));
      await open(url);
      expect(component.first()).toBe(40);
      expect(header("Cliente").getAttribute("aria-sort")).toBe("descending");
    });

    it("ignores invalid values", async () => {
      await open("/vehicles?active=maybe&clientId=abc&year=20222&createdFrom=2026-99-01&sort=password,asc&page=-2");
      expect(lastQuery().active).toBeNull();
      expect(lastQuery().clientId).toBeNull();
      expect(lastQuery().year).toBeNull();
      expect(lastQuery().createdFrom).toBeNull();
      expect(lastQuery().page).toBe(0);
      expect(lastQuery().sort).toEqual({ field: "licensePlate", direction: "asc" });
      expect(chipLabels()).toEqual([]);
    });

    it("drops a period whose start is after its end", async () => {
      await open("/vehicles?createdFrom=2026-12-20&createdTo=2026-12-01&brand=honda");
      expect(lastQuery().createdFrom).toBeNull();
      expect(lastQuery().createdTo).toBeNull();
      expect(chipLabels()).toEqual(["Marca: honda"]);
    });
  });

  describe("changing filters", () => {
    it("filters by status and goes back to the first page", async () => {
      vehicleService.findAll.and.callFake(() => of(pageOf(vehicles, 45)));
      await open("/vehicles?page=2");
      component.onFilter({ search: "", active: false });
      await settle();
      expect(router.url).toBe("/vehicles?active=false");
      expect(lastQuery().active).toBeFalse();
      expect(lastQuery().page).toBe(0);
      expect(chipLabels()).toEqual(["Status: Inativo"]);
    });

    it("combines the search and the status", async () => {
      await open();
      component.onFilter({ search: " abc ", active: true });
      await settle();
      expect(router.url).toBe("/vehicles?search=abc&active=true");
      expect(lastQuery()).toEqual(jasmine.objectContaining({ search: "abc", active: true }));
    });

    it("searches after the user stops typing", async () => {
      await open();
      const input = view().querySelector("input.search-input") as HTMLInputElement;
      input.value = "abc";
      input.dispatchEvent(new Event("input"));
      await flush();
      expect(vehicleService.findAll).toHaveBeenCalledTimes(1);
      await new Promise((resolve) => setTimeout(resolve, 600));
      await settle();
      expect(router.url).toBe("/vehicles?search=abc");
      expect(lastQuery().search).toBe("abc");
      expect(vehicleService.findAll).toHaveBeenCalledTimes(2);
    });

    it("filters by the owner", async () => {
      await open();
      component.onClientChange({ id: 1, label: "Carlos Almeida", data: { id: 1, name: "Carlos Almeida" } });
      await settle();
      expect(router.url).toBe("/vehicles?clientId=1");
      expect(lastQuery().clientId).toBe(1);
      expect(chipLabels()).toEqual(["Cliente: Carlos Almeida"]);
      expect(clientService.findById).not.toHaveBeenCalled();
    });

    it("looks for clients including the inactive ones", async () => {
      await open();
      component.searchClients("car").subscribe();
      expect(clientService.search).toHaveBeenCalledWith("car", true);
    });

    it("maps the client lookup results to options", async () => {
      await open();
      let options: unknown;
      (component.searchClients("car") as Observable<unknown>).subscribe((result) => (options = result));
      expect(options).toEqual([{ id: 1, label: "Carlos Almeida", data: { id: 1, name: "Carlos Almeida" } }]);
    });

    it("filters by brand after the user stops typing", async () => {
      await open();
      await type("brand-filter", " honda ");
      expect(router.url).toBe("/vehicles?brand=honda");
      expect(lastQuery().brand).toBe("honda");
      expect(chipLabels()).toEqual(["Marca: honda"]);
    });

    it("filters by model after the user stops typing", async () => {
      await open();
      await type("model-filter", "cg 160");
      expect(router.url).toBe("/vehicles?model=cg%20160");
      expect(lastQuery().model).toBe("cg 160");
      expect(chipLabels()).toEqual(["Modelo: cg 160"]);
    });

    it("filters by year after the user stops typing and limits it to four characters", async () => {
      await open();
      expect(field("year-filter").getAttribute("maxlength")).toBe("4");
      await type("year-filter", "2022");
      expect(router.url).toBe("/vehicles?year=2022");
      expect(lastQuery().year).toBe("2022");
      expect(chipLabels()).toEqual(["Ano: 2022"]);
    });

    it("filters by the registration period", async () => {
      await open();
      component.onCreatedPeriodChange({ from: "2026-01-01", to: "2026-03-31" });
      await settle();
      expect(router.url).toBe("/vehicles?createdFrom=2026-01-01&createdTo=2026-03-31");
      expect(lastQuery()).toEqual(
        jasmine.objectContaining({ createdFrom: "2026-01-01", createdTo: "2026-03-31" }),
      );
      expect(chipLabels()).toEqual(["Cadastro: 01/01/2026 – 31/03/2026"]);
    });

    it("combines every filter in one query", async () => {
      await open();
      component.onClientChange({ id: 1, label: "Carlos Almeida" });
      await settle();
      component.onBrandChange("honda");
      await settle();
      component.onModelChange("cg");
      await settle();
      component.onYearChange("2022");
      await settle();
      component.onFilter({ search: "abc", active: true });
      await settle();
      expect(lastQuery()).toEqual(
        jasmine.objectContaining({
          clientId: 1,
          brand: "honda",
          model: "cg",
          year: "2022",
          search: "abc",
          active: true,
        }),
      );
    });

    it("labels the filters of the advanced panel", async () => {
      await open();
      const labels = Array.from(view().querySelectorAll(".panel-body legend, .panel-body label")).map((el) =>
        el.textContent?.trim(),
      );
      expect(labels).toEqual(jasmine.arrayContaining(["Cliente", "Marca", "Modelo", "Ano", "Data de cadastro"]));
    });
  });

  describe("active filter chips", () => {
    it("removes a single filter and reloads", async () => {
      await open("/vehicles?brand=honda&clientId=1&page=1");
      await removeChip("Marca");
      expect(router.url).toBe("/vehicles?clientId=1");
      expect(lastQuery().brand).toBeNull();
      expect(lastQuery().clientId).toBe(1);
      expect(lastQuery().page).toBe(0);
    });

    it("empties the text field when its chip is removed", async () => {
      await open("/vehicles?model=cg");
      await removeChip("Modelo");
      expect(field("model-filter").value).toBe("");
      expect(lastQuery().model).toBeNull();
    });

    it("removes both ends of the period with its chip", async () => {
      await open("/vehicles?createdFrom=2026-01-01&createdTo=2026-03-31");
      await removeChip("Cadastro");
      expect(router.url).toBe("/vehicles");
      expect(chipLabels()).toEqual([]);
    });

    it("empties the search box when the search chip is removed", async () => {
      await open("/vehicles?search=abc");
      await removeChip("Busca");
      expect((view().querySelector("input.search-input") as HTMLInputElement).value).toBe("");
      expect(lastQuery().search).toBeNull();
    });

    it("clears every filter but keeps the sort", async () => {
      await open("/vehicles?active=true&clientId=1&year=2022&sort=brand,asc");
      (view().querySelector(".clear-all") as HTMLButtonElement).click();
      await settle();
      expect(router.url).toBe("/vehicles?sort=brand,asc");
      expect(chipLabels()).toEqual([]);
      expect(lastQuery().clientId).toBeNull();
      expect(lastQuery().sort).toEqual({ field: "brand", direction: "asc" });
    });
  });

  describe("sorting", () => {
    it("sorts on the server when a sortable header is clicked", async () => {
      await open();
      header("Marca").click();
      await settle();
      expect(router.url).toBe("/vehicles?sort=brand,asc");
      expect(lastQuery().sort).toEqual({ field: "brand", direction: "asc" });
      expect(lastQuery().page).toBe(0);
      expect(header("Marca").getAttribute("aria-sort")).toBe("ascending");
    });

    it("sorts by the owner name", async () => {
      await open();
      header("Cliente").click();
      await settle();
      expect(router.url).toBe("/vehicles?sort=client.name,asc");
      expect(lastQuery().sort).toEqual({ field: "client.name", direction: "asc" });
    });

    it("inverts the direction on the second click", async () => {
      await open("/vehicles?sort=model,asc");
      header("Modelo").click();
      await settle();
      expect(router.url).toBe("/vehicles?sort=model,desc");
      expect(lastQuery().sort).toEqual({ field: "model", direction: "desc" });
    });

    it("keeps the filters when sorting", async () => {
      await open("/vehicles?active=true");
      header("Ano").click();
      await settle();
      expect(router.url).toBe("/vehicles?active=true&sort=year,asc");
    });

    it("makes only the columns of the whitelist sortable", async () => {
      await open();
      const sortable = Array.from(view().querySelectorAll("th"))
        .filter((th) => th.hasAttribute("aria-sort"))
        .map((th) => th.textContent?.trim().replace(/\s+/g, " "));
      expect(sortable).toEqual(["Placa", "Marca", "Modelo", "Ano", "Cor", "Cliente", "Status", "Cadastro"]);
      expect(view().querySelectorAll("th").length).toBe(9);
    });

    it("shows the default sort on the plate column", async () => {
      await open();
      expect(header("Placa").getAttribute("aria-sort")).toBe("ascending");
    });
  });

  describe("paging", () => {
    it("moves to the next page through the URL", async () => {
      vehicleService.findAll.and.callFake(() => of(pageOf(vehicles, 45)));
      await open();
      (view().querySelector(".p-paginator-next") as HTMLButtonElement).click();
      await settle();
      expect(router.url).toBe("/vehicles?page=1");
      expect(lastQuery().page).toBe(1);
    });

    it("does not request the list twice for one change", async () => {
      await open();
      component.onFilter({ search: "", active: true });
      await settle();
      expect(vehicleService.findAll).toHaveBeenCalledTimes(2);
    });
  });

  describe("browser history", () => {
    it("restores the previous filters on back and the next ones on forward", async () => {
      await open();
      component.onFilter({ search: "", active: true });
      await settle();
      component.onBrandChange("honda");
      await settle();
      const location = TestBed.inject(Location);

      location.back();
      await settle();
      expect(lastQuery().brand).toBeNull();
      expect(chipLabels()).toEqual(["Status: Ativo"]);

      location.back();
      await settle();
      expect(lastQuery().active).toBeNull();
      expect(chipLabels()).toEqual([]);

      location.forward();
      await settle();
      expect(lastQuery().active).toBeTrue();
    });

    it("refills the text fields from the restored URL", async () => {
      await open();
      component.onBrandChange("honda");
      await settle();
      component.onBrandChange("yamaha");
      await settle();
      TestBed.inject(Location).back();
      await settle();
      expect(field("brand-filter").value).toBe("honda");
    });
  });

  describe("toggling the status", () => {
    it("asks for confirmation", async () => {
      await open();
      component.confirmToggleStatus(vehicles[0]);
      expect(confirmationService.confirm).toHaveBeenCalledWith(
        jasmine.objectContaining({ message: 'Deseja realmente desativar o veículo "ABC1D23"?' }),
      );
      confirmationService.confirm.calls.reset();
      component.confirmToggleStatus(vehicles[1]);
      expect(confirmationService.confirm).toHaveBeenCalledWith(
        jasmine.objectContaining({ message: 'Deseja realmente ativar o veículo "XYZ9K88"?' }),
      );
    });

    it("toggles through the service and reloads the current page with the filters", async () => {
      vehicleService.findAll.and.callFake(() => of(pageOf(vehicles, 45)));
      await open("/vehicles?brand=honda&page=1");
      vehicleService.findAll.calls.reset();
      component.toggleStatus(vehicles[0]);
      await settle();
      expect(vehicleService.toggleStatus).toHaveBeenCalledWith(5);
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: "success" }));
      expect(vehicleService.findAll).toHaveBeenCalledTimes(1);
      expect(lastQuery()).toEqual(jasmine.objectContaining({ brand: "honda", page: 1 }));
    });

    it("confirms from the row action", async () => {
      await open();
      (view().querySelector('tbody button[aria-label="Desativar"]') as HTMLButtonElement).click();
      expect(confirmationService.confirm).toHaveBeenCalled();
    });

    it("reports a failure to toggle", async () => {
      vehicleService.toggleStatus.and.returnValue(throwError(() => new Error("err")));
      await open();
      vehicleService.findAll.calls.reset();
      component.toggleStatus(vehicles[0]);
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: "error" }));
      expect(vehicleService.findAll).not.toHaveBeenCalled();
    });
  });

  it("confirms deletion with escaped names and refreshes on success", async () => {
    await open();
    vehicleService.delete.and.returnValue(of(void 0));
    component.confirmDelete({ ...vehicles[0], licensePlate: "<b>" });
    const confirmation = confirmationService.confirm.calls.mostRecent().args[0];
    expect(confirmation.header).toBe("Excluir veículo?");
    expect(confirmation.message).toContain("&lt;b&gt;");
    expect(confirmation.defaultFocus).toBe("reject");
    expect(confirmation.acceptLabel).toBe("Excluir");
    expect(confirmation.rejectLabel).toBe("Cancelar");
    expect(vehicleService.delete).not.toHaveBeenCalled();
    vehicleService.findAll.calls.reset();
    confirmation.accept?.();
    expect(vehicleService.delete).toHaveBeenCalledWith(vehicles[0].id!);
    expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({
      severity: "success", detail: "Veículo excluído com sucesso.",
    }));
    expect(vehicleService.findAll).toHaveBeenCalled();
  });

  for (const status of [400, 404, 409, 500]) {
    it(`handles deletion failure with status ${status}`, async () => {
    await open();
    vehicleService.delete.and.returnValue(throwError(() => ({ status, error: { message: "API message" } })));
      component.confirmDelete(vehicles[0]);
      confirmationService.confirm.calls.mostRecent().args[0].accept?.();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({
        severity: status === 409 ? "warn" : "error",
        detail: status === 500 ? "Não foi possível excluir o veículo" : "API message",
      }));
    });
  }


  it("returns to the previous page after deleting its last row and preserves filters", async () => {
    vehicleService.findAll.and.returnValue(of(pageOf(vehicles, 21)));
    await open("/vehicles?active=true&page=1");
    vehicleService.delete.and.returnValue(of(void 0));
    vehicleService.findAll.and.callFake((query) =>
      of(query?.page === 1 ? pageOf([], 20) : pageOf(vehicles, 20)),
    );
    component.confirmDelete(vehicles[0]);
    confirmationService.confirm.calls.mostRecent().args[0].accept?.();
    await settle();
    expect(lastQuery().page).toBe(0);
    expect(lastQuery().active).toBeTrue();
  });

  it("exports with the current filters and pagination independent of the visible page", async () => {
    await open("/vehicles?search=teste");
    const exporter = spyOn(TestBed.inject(ExportService), "export").and.returnValue(of({ count: 0, done: true, warning: "" }));
    harness.routeNativeElement?.querySelector<HTMLButtonElement>("app-export-button button")?.click();
    expect(exporter).toHaveBeenCalled();
    exporter.calls.mostRecent().args[1](0, 100).subscribe();
    expect(vehicleService.findAll).toHaveBeenCalledWith(jasmine.objectContaining({ search: "teste", page: 0, size: 100 }));
  });
});
