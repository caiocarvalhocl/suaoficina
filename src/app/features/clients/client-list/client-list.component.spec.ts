import { ExportService } from "@core/services/export.service";
import { TestBed } from "@angular/core/testing";
import { Location } from "@angular/common";
import { provideLocationMocks } from "@angular/common/testing";
import { Router, provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { ConfirmationService, MessageService } from "primeng/api";
import { of, throwError } from "rxjs";

import { ClientListComponent } from "./client-list.component";
import { Client, ClientQuery, ClientService } from "../../../core/services/client.service";
import { providePtBrLocale } from "../../../core/config/locale";
import { provideSignedInAs } from "@core/auth/permission.testing";
import { Page } from "@shared/types/Page";

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe("ClientListComponent", () => {
  let harness: RouterTestingHarness;
  let component: ClientListComponent;
  let router: Router;
  let clientService: jasmine.SpyObj<ClientService>;
  let confirmationService: jasmine.SpyObj<ConfirmationService>;
  let messageService: jasmine.SpyObj<MessageService>;

  const clients: Client[] = [
    {
      id: 1,
      name: "Carlos Almeida",
      email: "carlos@example.com",
      documentNumber: "529.982.247-25",
      phone: "(11) 98888-1001",
      city: "São Paulo",
      state: "SP",
      totalVehicles: 2,
      active: true,
      createdAt: "2026-03-10T09:00:00",
    },
    { id: 2, name: "Mariana Souza", active: false },
  ];

  const pageOf = (content: Client[], totalElements = content.length): Page<Client> => ({
    content,
    totalElements,
    totalPages: Math.max(Math.ceil(totalElements / 20), 1),
    size: 20,
    number: 0,
  });

  const lastQuery = (): ClientQuery => clientService.findAll.calls.mostRecent().args[0] as ClientQuery;
  const view = (): HTMLElement => harness.routeNativeElement as HTMLElement;
  const settle = async (): Promise<void> => {
    harness.detectChanges();
    await flush();
    harness.detectChanges();
  };

  const open = async (url = "/clients"): Promise<void> => {
    harness = await RouterTestingHarness.create();
    component = await harness.navigateByUrl(url, ClientListComponent);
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

  beforeEach(() => {
    clientService = jasmine.createSpyObj("ClientService", ["findAll", "toggleStatus"]);
    clientService.findAll.and.callFake(() => of(pageOf(clients)));
    clientService.toggleStatus.and.returnValue(of({ id: 1, name: "Carlos Almeida", active: false }));

    TestBed.configureTestingModule({
      providers: [
        provideSignedInAs("ADMIN"),
        provideRouter([{ path: "clients", component: ClientListComponent }]),
        provideLocationMocks(),
        provideNoopAnimations(),
        providePtBrLocale(),
        { provide: ClientService, useValue: clientService },
        ConfirmationService,
        MessageService,
      ],
    });
    TestBed.overrideComponent(ClientListComponent, { set: { providers: [] } });
    router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
    const realConfirmation = TestBed.inject(ConfirmationService);
    const realMessages = TestBed.inject(MessageService);
    spyOn(realConfirmation, "confirm");
    spyOn(realMessages, "add");
    confirmationService = realConfirmation as jasmine.SpyObj<ConfirmationService>;
    messageService = realMessages as jasmine.SpyObj<MessageService>;
  });

  it("displays formatted alphanumeric CNPJ and forwards document searches", async () => {
    clientService.findAll.and.returnValue(of(pageOf([{ ...clients[0], documentNumber: "12abc34501de35" }])));
    await open();
    expect(view().textContent).toContain("12.ABC.345/01DE-35");
    component.onFilter({ search: "12.abc.345/01de", active: null });
    await settle();
    expect(lastQuery().search).toBe("12.abc.345/01de");
  });

  describe("loading", () => {
    it("loads the first page sorted by name with no filters", async () => {
      await open();
      expect(clientService.findAll).toHaveBeenCalledTimes(1);
      expect(lastQuery()).toEqual({
        search: null,
        active: null,
        createdFrom: null,
        createdTo: null,
        page: 0,
        size: 20,
        sort: { field: "name", direction: "asc" },
      });
      expect(component.clients().length).toBe(2);
      expect(component.totalRecords()).toBe(2);
      expect(component.loading()).toBeFalse();
      expect(view().querySelector(".active-filters")).toBeNull();
    });

    it("shows an error toast when loading fails", async () => {
      clientService.findAll.and.returnValue(throwError(() => new Error("boom")));
      await open();
      expect(component.loading()).toBeFalse();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: "error" }));
    });

    it("goes to the last page when the requested one is past the end", async () => {
      clientService.findAll.and.callFake((query) =>
        of(
          (query as ClientQuery).page === 5
            ? { content: [], totalElements: 45, totalPages: 3, size: 20, number: 5 }
            : pageOf(clients, 45),
        ),
      );
      await open("/clients?page=5");
      await settle();
      expect(router.url).toBe("/clients?page=2");
      expect(lastQuery().page).toBe(2);
    });

    it("shows the data of each client", async () => {
      await open();
      const cells = Array.from(view().querySelectorAll("tbody tr")[0].querySelectorAll("td")).map((cell) =>
        cell.textContent?.trim().replace(/\s+/g, " "),
      );
      expect(cells.slice(0, 7)).toEqual([
        "Carlos Almeidacarlos@example.com",
        "529.982.247-25",
        "(11) 98888-1001",
        "São Paulo/SP",
        "2",
        "Ativo",
        "10/03/2026",
      ]);
    });

    it("shows a dash for the registration date when it is unknown", async () => {
      await open();
      const cells = view().querySelectorAll("tbody tr")[1].querySelectorAll("td");
      expect(cells[6].textContent?.trim()).toBe("-");
    });

    it("shows the empty state", async () => {
      clientService.findAll.and.callFake(() => of(pageOf([])));
      await open();
      expect(view().querySelector(".empty-state")?.textContent).toContain("Nenhum cliente encontrado");
    });
  });

  describe("restoring from the URL", () => {
    const url = "/clients?search=ana&active=false&createdFrom=2026-01-01&createdTo=2026-03-31&page=2&sort=city,desc";

    it("sends every filter, the page and the sort to the API", async () => {
      clientService.findAll.and.callFake(() => of(pageOf(clients, 45)));
      await open(url);
      expect(lastQuery()).toEqual({
        search: "ana",
        active: false,
        createdFrom: "2026-01-01",
        createdTo: "2026-03-31",
        page: 2,
        size: 20,
        sort: { field: "city", direction: "desc" },
      });
    });

    it("summarizes the filters as chips with human labels", async () => {
      await open(url);
      expect(chipLabels()).toEqual(["Busca: ana", "Status: Inativo", "Cadastro: 01/01/2026 – 31/03/2026"]);
    });

    it("shows the search text and the open advanced panel", async () => {
      await open(url);
      expect((view().querySelector("input.search-input") as HTMLInputElement).value).toBe("ana");
      expect(view().querySelector(".filter-button")?.getAttribute("aria-expanded")).toBe("true");
      expect(view().querySelector(".filter-button")?.getAttribute("aria-label")).toBe("Filtros (2 ativos)");
    });

    it("keeps the advanced panel closed while only basic filters are active", async () => {
      await open("/clients?search=ana");
      expect(view().querySelector(".filter-button")?.getAttribute("aria-expanded")).toBe("false");
    });

    it("shows the page and the sorted column", async () => {
      clientService.findAll.and.callFake(() => of(pageOf(clients, 45)));
      await open(url);
      expect(component.first()).toBe(40);
      expect(header("Cidade").getAttribute("aria-sort")).toBe("descending");
    });

    it("ignores invalid values", async () => {
      await open("/clients?active=maybe&createdFrom=2026-99-01&sort=password,asc&page=-2");
      expect(lastQuery().active).toBeNull();
      expect(lastQuery().createdFrom).toBeNull();
      expect(lastQuery().page).toBe(0);
      expect(lastQuery().sort).toEqual({ field: "name", direction: "asc" });
      expect(chipLabels()).toEqual([]);
    });

    it("drops a period whose start is after its end", async () => {
      await open("/clients?createdFrom=2026-12-20&createdTo=2026-12-01");
      expect(lastQuery().createdFrom).toBeNull();
      expect(lastQuery().createdTo).toBeNull();
      expect(chipLabels()).toEqual([]);
    });

    it("accepts a period with a single end", async () => {
      await open("/clients?createdTo=2026-03-31");
      expect(lastQuery().createdFrom).toBeNull();
      expect(lastQuery().createdTo).toBe("2026-03-31");
      expect(chipLabels()).toEqual(["Cadastro: até 31/03/2026"]);
    });
  });

  describe("changing filters", () => {
    it("filters by status and goes back to the first page", async () => {
      clientService.findAll.and.callFake(() => of(pageOf(clients, 45)));
      await open("/clients?page=2");
      component.onFilter({ search: "", active: true });
      await settle();
      expect(router.url).toBe("/clients?active=true");
      expect(lastQuery().active).toBeTrue();
      expect(lastQuery().page).toBe(0);
      expect(chipLabels()).toEqual(["Status: Ativo"]);
    });

    it("combines the search and the status", async () => {
      await open();
      component.onFilter({ search: " carlos ", active: false });
      await settle();
      expect(router.url).toBe("/clients?search=carlos&active=false");
      expect(lastQuery()).toEqual(jasmine.objectContaining({ search: "carlos", active: false }));
    });

    it("searches after the user stops typing", async () => {
      await open();
      const input = view().querySelector("input.search-input") as HTMLInputElement;
      input.value = "carlos";
      input.dispatchEvent(new Event("input"));
      await flush();
      expect(clientService.findAll).toHaveBeenCalledTimes(1);
      await new Promise((resolve) => setTimeout(resolve, 600));
      await settle();
      expect(router.url).toBe("/clients?search=carlos");
      expect(lastQuery().search).toBe("carlos");
      expect(clientService.findAll).toHaveBeenCalledTimes(2);
    });

    it("filters by the registration period", async () => {
      await open();
      component.onCreatedPeriodChange({ from: "2026-01-01", to: "2026-03-31" });
      await settle();
      expect(router.url).toBe("/clients?createdFrom=2026-01-01&createdTo=2026-03-31");
      expect(lastQuery()).toEqual(
        jasmine.objectContaining({ createdFrom: "2026-01-01", createdTo: "2026-03-31" }),
      );
      expect(chipLabels()).toEqual(["Cadastro: 01/01/2026 – 31/03/2026"]);
    });

    it("filters by the registration period typed in the period filter", async () => {
      await open();
      const from = view().querySelector("#created-period") as HTMLInputElement;
      from.dispatchEvent(new KeyboardEvent("keydown", { key: "1" }));
      from.value = "15/02/2026";
      from.dispatchEvent(new Event("input"));
      await settle();
      expect(lastQuery().createdFrom).toBe("2026-02-15");
      expect(lastQuery().createdTo).toBeNull();
    });

    it("labels the advanced filter", async () => {
      await open();
      const labels = Array.from(view().querySelectorAll(".date-row label")).map((el) => el.textContent?.trim());
      expect(labels).toEqual(["Data de cadastro"]);
    });
  });

  describe("active filter chips", () => {
    it("removes a single filter and reloads", async () => {
      await open("/clients?search=ana&active=true&page=1");
      await removeChip("Status");
      expect(router.url).toBe("/clients?search=ana");
      expect(lastQuery().active).toBeNull();
      expect(lastQuery().search).toBe("ana");
      expect(lastQuery().page).toBe(0);
    });

    it("removes both ends of the period with its chip", async () => {
      await open("/clients?createdFrom=2026-01-01&createdTo=2026-03-31");
      await removeChip("Cadastro");
      expect(router.url).toBe("/clients");
      expect(chipLabels()).toEqual([]);
    });

    it("empties the search box when the search chip is removed", async () => {
      await open("/clients?search=ana");
      await removeChip("Busca");
      expect((view().querySelector("input.search-input") as HTMLInputElement).value).toBe("");
      expect(lastQuery().search).toBeNull();
    });

    it("clears every filter but keeps the sort", async () => {
      await open("/clients?active=true&createdFrom=2026-01-01&sort=phone,asc");
      (view().querySelector(".clear-all") as HTMLButtonElement).click();
      await settle();
      expect(router.url).toBe("/clients?sort=phone,asc");
      expect(chipLabels()).toEqual([]);
      expect(lastQuery().active).toBeNull();
      expect(lastQuery().sort).toEqual({ field: "phone", direction: "asc" });
    });
  });

  describe("sorting", () => {
    it("sorts on the server when a sortable header is clicked", async () => {
      await open();
      header("CPF/CNPJ").click();
      await settle();
      expect(router.url).toBe("/clients?sort=documentNumber,asc");
      expect(lastQuery().sort).toEqual({ field: "documentNumber", direction: "asc" });
      expect(lastQuery().page).toBe(0);
      expect(header("CPF/CNPJ").getAttribute("aria-sort")).toBe("ascending");
    });

    it("inverts the direction on the second click", async () => {
      await open("/clients?sort=phone,asc");
      header("Telefone").click();
      await settle();
      expect(router.url).toBe("/clients?sort=phone,desc");
      expect(lastQuery().sort).toEqual({ field: "phone", direction: "desc" });
    });

    it("keeps the filters when sorting", async () => {
      await open("/clients?active=true");
      header("Cadastro").click();
      await settle();
      expect(router.url).toBe("/clients?active=true&sort=createdAt,asc");
    });

    it("makes only the columns of the whitelist sortable", async () => {
      await open();
      const sortable = Array.from(view().querySelectorAll("th"))
        .filter((th) => th.hasAttribute("aria-sort"))
        .map((th) => th.textContent?.trim().replace(/\s+/g, " "));
      expect(sortable).toEqual(["Nome", "CPF/CNPJ", "Telefone", "Cidade", "Status", "Cadastro"]);
      expect(view().querySelectorAll("th").length).toBe(8);
    });

    it("shows the default sort on the name column", async () => {
      await open();
      expect(header("Nome").getAttribute("aria-sort")).toBe("ascending");
    });
  });

  describe("paging", () => {
    it("moves to the next page through the URL", async () => {
      clientService.findAll.and.callFake(() => of(pageOf(clients, 45)));
      await open();
      (view().querySelector(".p-paginator-next") as HTMLButtonElement).click();
      await settle();
      expect(router.url).toBe("/clients?page=1");
      expect(lastQuery().page).toBe(1);
    });

    it("does not request the list twice for one change", async () => {
      await open();
      component.onFilter({ search: "", active: true });
      await settle();
      expect(clientService.findAll).toHaveBeenCalledTimes(2);
    });
  });

  describe("browser history", () => {
    it("restores the previous filters on back and the next ones on forward", async () => {
      await open();
      component.onFilter({ search: "", active: true });
      await settle();
      component.onFilter({ search: "", active: false });
      await settle();
      const location = TestBed.inject(Location);

      location.back();
      await settle();
      expect(lastQuery().active).toBeTrue();
      expect(chipLabels()).toEqual(["Status: Ativo"]);

      location.back();
      await settle();
      expect(lastQuery().active).toBeNull();
      expect(chipLabels()).toEqual([]);

      location.forward();
      await settle();
      expect(lastQuery().active).toBeTrue();
    });
  });

  describe("toggling the status", () => {
    it("escapes client names in confirmations", async () => {
      await open();
      component.confirmToggleStatus({ ...clients[0], name: "<b>Ana & João</b>" });
      expect(confirmationService.confirm.calls.mostRecent().args[0].message).toContain("&lt;b&gt;Ana &amp; João&lt;/b&gt;");
    });

    it("asks for confirmation", async () => {
      await open();
      component.confirmToggleStatus(clients[0]);
      expect(confirmationService.confirm).toHaveBeenCalledWith(
        jasmine.objectContaining({ message: 'Deseja realmente desativar o cliente "Carlos Almeida"?' }),
      );
      confirmationService.confirm.calls.reset();
      component.confirmToggleStatus(clients[1]);
      expect(confirmationService.confirm).toHaveBeenCalledWith(
        jasmine.objectContaining({ message: 'Deseja realmente ativar o cliente "Mariana Souza"?' }),
      );
    });

    it("toggles through the service and reloads the current page with the filters", async () => {
      clientService.findAll.and.callFake(() => of(pageOf(clients, 45)));
      await open("/clients?active=true&page=1");
      clientService.findAll.calls.reset();
      component.toggleStatus(clients[0]);
      await settle();
      expect(clientService.toggleStatus).toHaveBeenCalledWith(1);
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: "success" }));
      expect(clientService.findAll).toHaveBeenCalledTimes(1);
      expect(lastQuery()).toEqual(jasmine.objectContaining({ active: true, page: 1 }));
    });

    it("confirms from the row action", async () => {
      await open();
      (view().querySelector('tbody button[aria-label="Desativar"]') as HTMLButtonElement).click();
      expect(confirmationService.confirm).toHaveBeenCalled();
    });

    it("reports a failure to toggle", async () => {
      clientService.toggleStatus.and.returnValue(throwError(() => new Error("err")));
      await open();
      clientService.findAll.calls.reset();
      component.toggleStatus(clients[0]);
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: "error" }));
      expect(clientService.findAll).not.toHaveBeenCalled();
    });
  });
  it("exports with the current filters and pagination independent of the visible page", async () => {
    await open("/clients?search=teste");
    const exporter = spyOn(TestBed.inject(ExportService), "export").and.returnValue(of({ count: 0, done: true, warning: "" }));
    harness.routeNativeElement?.querySelector<HTMLButtonElement>("app-export-button button")?.click();
    expect(exporter).toHaveBeenCalled();
    exporter.calls.mostRecent().args[1](0, 100).subscribe();
    expect(clientService.findAll).toHaveBeenCalledWith(jasmine.objectContaining({ search: "teste", page: 0, size: 100 }));
  });
});
