import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { ConfirmationService, MessageService } from "primeng/api";
import { of } from "rxjs";
import { VehicleListComponent } from "./vehicle-list.component";
import { Vehicle, VehicleService } from "../../../core/services/vehicle.service";
import { ClientService } from "../../../core/services/client.service";
import { UserRole } from "../../../core/services/auth.service";
import { provideSignedInAs } from "@core/auth/permission.testing";
import { Page } from "@shared/types/Page";

describe("VehicleListComponent by role", () => {
  const page: Page<Vehicle> = {
    content: [
      {
        id: 1,
        clientId: 1,
        clientName: "Maria",
        licensePlate: "ABC1D23",
        brand: "Honda",
        model: "CG 160",
        active: true,
      } as Vehicle,
    ],
    totalElements: 1,
    totalPages: 1,
    size: 20,
    number: 0,
  };

  const render = async (role: UserRole): Promise<HTMLElement> => {
    const vehicleService = jasmine.createSpyObj<VehicleService>("VehicleService", ["findAll"]);
    vehicleService.findAll.and.returnValue(of(page));
    const clientService = jasmine.createSpyObj<ClientService>("ClientService", ["search", "findById"]);
    await TestBed.configureTestingModule({
      imports: [VehicleListComponent],
      providers: [
        provideSignedInAs(role),
        provideRouter([]),
        provideNoopAnimations(),
        MessageService,
        ConfirmationService,
        { provide: VehicleService, useValue: vehicleService },
        { provide: ClientService, useValue: clientService },
      ],
    }).compileComponents();
    const fixture: ComponentFixture<VehicleListComponent> = TestBed.createComponent(VehicleListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it("offers creating and editing to an admin", async () => {
    const view = await render("ADMIN");
    expect(view.querySelector('a[href="/vehicles/new"]')).not.toBeNull();
    expect(view.querySelector('tbody a[href="/vehicles/1"]')).not.toBeNull();
    expect(view.querySelector('tbody button[aria-label="Excluir"]')).not.toBeNull();
    expect(view.querySelector('tbody button[aria-label="Desativar"]')).not.toBeNull();
  });

  it("is read only for a mechanic but keeps the service history", async () => {
    const view = await render("MECANICO");
    expect(view.querySelector("tbody")?.textContent).toContain("ABC1D23");
    expect(view.querySelector('a[href="/vehicles/new"]')).toBeNull();
    expect(view.querySelector('tbody a[href="/vehicles/1"]')).toBeNull();
    expect(view.querySelector('tbody button[aria-label="Excluir"]')).toBeNull();
    expect(view.querySelector("tbody app-table-actions button")).toBeNull();
    expect(view.querySelector('tbody a[href="/vehicles/1/history"]')).not.toBeNull();
  });

  it("hides the client lookup for a mechanic", async () => {
    const view = await render("MECANICO");
    expect(view.querySelector("input.search-input")).not.toBeNull();
    expect(view.querySelector("#client-filter")).toBeNull();
    expect(view.querySelector("tbody")?.textContent).toContain("Maria");
    expect(TestBed.inject(ClientService).findById).not.toHaveBeenCalled();
    expect(TestBed.inject(ClientService).search).not.toHaveBeenCalled();
    expect(view.querySelector("#brand-filter")).not.toBeNull();
    expect(view.querySelector("#model-filter")).not.toBeNull();
    expect(view.querySelector("#year-filter")).not.toBeNull();
    expect(view.querySelector("app-filter-panel app-period-filter")).not.toBeNull();
  });
});
