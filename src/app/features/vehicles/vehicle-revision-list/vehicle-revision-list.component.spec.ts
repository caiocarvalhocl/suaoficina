import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { provideRouter } from "@angular/router";
import { provideSignedInAs } from "@core/auth/permission.testing";
import { NEVER, of, throwError } from "rxjs";
import { VehicleRevisionListComponent } from "./vehicle-revision-list.component";
import { VehicleRevision, VehicleService } from "@core/services/vehicle.service";
import { Page } from "@shared/types/Page";

describe("VehicleRevisionListComponent", () => {
  let fixture: ComponentFixture<VehicleRevisionListComponent>;
  let component: VehicleRevisionListComponent;
  let vehicleService: jasmine.SpyObj<VehicleService>;

  const byMonths: VehicleRevision = {
    clientId: 3,
    clientName: "Carlos Almeida",
    clientPhone: "(11) 98888-1001",
    vehicleId: 7,
    licensePlate: "ABC1D23",
    brand: "Honda",
    model: "CG 160",
    lastServiceOrderId: 12,
    lastServiceDate: "2026-03-15",
    lastServiceMileage: 15000,
    currentMileage: 15800,
    revisionIntervalMonths: 6,
    revisionIntervalKm: null,
    monthsSinceLastService: 9,
    kmSinceLastService: 800,
    triggeredBy: ["MONTHS"],
  };

  const byBoth: VehicleRevision = {
    ...byMonths,
    clientId: 4,
    clientName: "Mariana Souza",
    clientPhone: null,
    vehicleId: 8,
    licensePlate: "XYZ9K87",
    brand: "Yamaha",
    model: "MT-03",
    lastServiceOrderId: 15,
    lastServiceDate: "2026-04-01",
    lastServiceMileage: 20000,
    currentMileage: 24500,
    revisionIntervalKm: 3000,
    monthsSinceLastService: 1,
    kmSinceLastService: 4500,
    triggeredBy: ["MONTHS", "KM"],
  };

  const byKmWithoutMileage: VehicleRevision = {
    ...byMonths,
    vehicleId: 9,
    licensePlate: "KLM7N89",
    lastServiceMileage: null,
    currentMileage: null,
    kmSinceLastService: null,
    monthsSinceLastService: 1,
    triggeredBy: ["MONTHS"],
  };

  const page = (
    content: VehicleRevision[],
    totalElements = content.length,
  ): Page<VehicleRevision> => ({
    content,
    totalElements,
    totalPages: 1,
    size: 20,
    number: 0,
  });

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;

  const rows = (): HTMLElement[] =>
    Array.from(element().querySelectorAll<HTMLElement>("tbody tr"));

  const create = (): void => {
    fixture = TestBed.createComponent(VehicleRevisionListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  beforeEach(async () => {
    vehicleService = jasmine.createSpyObj("VehicleService", ["findRevisionDue"]);
    vehicleService.findRevisionDue.and.returnValue(of(page([byMonths, byBoth])));

    await TestBed.configureTestingModule({
      imports: [VehicleRevisionListComponent],
      providers: [
        provideRouter([]),
        provideSignedInAs("ADMIN"),
        provideNoopAnimations(),
        { provide: VehicleService, useValue: vehicleService },
      ],
    }).compileComponents();
  });

  it("hides the client phone for a mechanic", () => {
    const mechanic = provideSignedInAs("MECANICO");
    TestBed.overrideProvider(mechanic.provide, { useValue: mechanic.useValue });
    create();
    expect(element().querySelector(".client-phone")).toBeNull();
    expect(element().querySelector('a[href^="https://wa.me/"]')).toBeNull();
    expect(element().textContent).toContain(byMonths.clientName);
  });

  it("loads the first page with the default size", () => {
    create();

    expect(vehicleService.findRevisionDue).toHaveBeenCalledOnceWith(0, 20);
    expect(component.revisions().length).toBe(2);
    expect(component.totalRecords()).toBe(2);
    expect(component.loading()).toBeFalse();
  });

  it("links valid phones to the relevant revision reminder", () => {
    create();
    const link = rows()[0].querySelector<HTMLAnchorElement>('a[href^="https://wa.me/"]');
    expect(link?.href).toBe("https://wa.me/5511988881001?text=" + encodeURIComponent("Olá! A revisão da sua moto Honda CG 160 (ABC1D23) está vencida por tempo. Vamos agendar?"));
    expect(link?.target).toBe("_blank");
    expect(link?.rel).toBe("noopener noreferrer");
    expect(rows()[1].querySelector('a[href^="https://wa.me/"]')).toBeNull();
  });

  it("renders the client, phone and vehicle of each row", () => {
    create();

    const first = rows()[0].textContent ?? "";
    expect(first).toContain("Carlos Almeida");
    expect(first).toContain("(11) 98888-1001");
    expect(first).toContain("ABC1D23");
    expect(first).toContain("Honda CG 160");
  });

  it("renders the last service date, mileages and elapsed time", () => {
    create();

    const first = rows()[0].textContent ?? "";
    expect(first).toContain("15/03/2026");
    expect(first).toContain("15.000 km");
    expect(first).toContain("15.800 km");
    expect(first).toContain("9 meses");
    expect(first).toContain("800 km");
  });

  it("uses the singular for one month", () => {
    create();

    expect(rows()[1].textContent).toContain("1 mês");
    expect(rows()[1].textContent).not.toContain("1 meses");
  });

  it("shows a placeholder for a missing phone and for unknown mileages", () => {
    vehicleService.findRevisionDue.and.returnValue(of(page([byBoth, byKmWithoutMileage])));
    create();

    expect(rows()[0].querySelector(".client-phone")?.textContent?.trim()).toBe("-");
    const cells = Array.from(rows()[1].querySelectorAll("td")).map(
      (cell) => cell.textContent?.trim(),
    );
    expect(cells[4]).toBe("-");
    expect(cells[5]).toBe("-");
    expect(cells[7]).toBe("-");
  });

  it("labels the criterion that triggered the revision", () => {
    create();

    const badges = (row: HTMLElement): string[] =>
      Array.from(row.querySelectorAll(".p-tag")).map((tag) => tag.textContent?.trim() ?? "");
    expect(badges(rows()[0])).toEqual(["Meses"]);
    expect(badges(rows()[1])).toEqual(["Meses", "Km"]);
  });

  it("shows only the Km badge when only the mileage criterion triggered", () => {
    vehicleService.findRevisionDue.and.returnValue(
      of(page([{ ...byBoth, monthsSinceLastService: 0, triggeredBy: ["KM"] }])),
    );
    create();

    const badges = Array.from(rows()[0].querySelectorAll(".p-tag")).map(
      (tag) => tag.textContent?.trim(),
    );
    expect(badges).toEqual(["Km"]);
  });

  it("links each row to the vehicle history", () => {
    create();

    const links = rows().map((row) => row.querySelector("a")?.getAttribute("href"));
    expect(links).toEqual(["/vehicles/7/history", "/vehicles/8/history"]);
    expect(
      element().querySelector('a[aria-label="Histórico de atendimentos do veículo ABC1D23"]'),
    ).not.toBeNull();
  });

  it("does not link to the service order form", () => {
    create();

    const hrefs = Array.from(element().querySelectorAll("tbody a")).map(
      (anchor) => anchor.getAttribute("href") ?? "",
    );
    expect(hrefs.some((href) => href.includes("service-orders"))).toBeFalse();
  });

  it("keeps the order returned by the API", () => {
    create();

    const plates = rows().map((row) => row.querySelector(".plate")?.textContent?.trim());
    expect(plates).toEqual(["ABC1D23", "XYZ9K87"]);
  });

  it("uses accessible column headers and a labelled region", () => {
    create();

    const headers = Array.from(element().querySelectorAll("thead th"));
    expect(headers.length).toBe(10);
    expect(headers.every((th) => th.getAttribute("scope") === "col")).toBeTrue();
    expect(element().querySelector("section[aria-label='Veículos com revisão pendente']")).not.toBeNull();
  });

  it("shows the empty state when no vehicle is due", () => {
    vehicleService.findRevisionDue.and.returnValue(of(page([])));
    create();

    expect(element().querySelector(".empty-state")?.textContent).toContain(
      "Nenhum veículo com revisão pendente",
    );
  });

  it("shows the loading state while the list is being fetched", () => {
    vehicleService.findRevisionDue.and.returnValue(NEVER);
    create();

    expect(component.loading()).toBeTrue();
    expect(element().querySelector(".p-datatable-loading-overlay")).not.toBeNull();
  });

  it("shows an error state with retry when the list fails to load", () => {
    vehicleService.findRevisionDue.and.returnValue(throwError(() => new Error("fail")));
    create();

    expect(component.failed()).toBeTrue();
    expect(element().querySelector("[role='alert']")?.textContent).toContain(
      "Não foi possível carregar as revisões pendentes",
    );
    expect(element().querySelector("table")).toBeNull();
  });

  it("retries the same page when the retry button is clicked", () => {
    vehicleService.findRevisionDue.and.returnValue(throwError(() => new Error("fail")));
    create();
    vehicleService.findRevisionDue.and.returnValue(of(page([byMonths])));

    element().querySelector<HTMLButtonElement>("[role='alert'] button")?.click();
    fixture.detectChanges();

    expect(component.failed()).toBeFalse();
    expect(rows().length).toBe(1);
    expect(vehicleService.findRevisionDue.calls.mostRecent().args).toEqual([0, 20]);
  });

  it("requests the chosen page from the server", () => {
    create();
    vehicleService.findRevisionDue.calls.reset();

    component.onPage({ first: 40, rows: 20 });

    expect(vehicleService.findRevisionDue).toHaveBeenCalledOnceWith(2, 20);
    expect(component.first()).toBe(40);
  });

  it("defaults the page request to the first page", () => {
    create();
    vehicleService.findRevisionDue.calls.reset();

    component.onPage({});

    expect(vehicleService.findRevisionDue).toHaveBeenCalledOnceWith(0, 20);
  });

  it("reports the server total in the paginator", () => {
    vehicleService.findRevisionDue.and.returnValue(of(page([byMonths, byBoth], 45)));
    create();

    expect(element().querySelector(".p-paginator-current")?.textContent).toContain(
      "de 45 veículos",
    );
  });
});
