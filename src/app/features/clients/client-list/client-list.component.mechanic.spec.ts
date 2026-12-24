import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { ConfirmationService, MessageService } from "primeng/api";
import { of } from "rxjs";
import { ClientListComponent } from "./client-list.component";
import { Client, ClientService } from "../../../core/services/client.service";
import { UserRole } from "../../../core/services/auth.service";
import { provideSignedInAs } from "@core/auth/permission.testing";
import { Page } from "@shared/types/Page";

describe("ClientListComponent by role", () => {
  const page: Page<Client> = {
    content: [{ id: 1, name: "João", active: true }],
    totalElements: 1,
    totalPages: 1,
    size: 20,
    number: 0,
  };

  const render = async (role: UserRole): Promise<HTMLElement> => {
    const clientService = jasmine.createSpyObj<ClientService>("ClientService", ["findAll"]);
    clientService.findAll.and.returnValue(of(page));
    await TestBed.configureTestingModule({
      imports: [ClientListComponent],
      providers: [
        provideSignedInAs(role),
        provideRouter([]),
        provideNoopAnimations(),
        MessageService,
        ConfirmationService,
        { provide: ClientService, useValue: clientService },
      ],
    }).compileComponents();
    const fixture: ComponentFixture<ClientListComponent> = TestBed.createComponent(ClientListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it("offers creating and editing to an operator", async () => {
    const view = await render("OPERADOR");
    expect(view.querySelector('a[href="/clients/new"]')).not.toBeNull();
    expect(view.querySelector('tbody a[href="/clients/1"]')).not.toBeNull();
    expect(view.querySelector('tbody button[aria-label="Desativar"]')).not.toBeNull();
  });

  it("lets an operator use every filter", async () => {
    const view = await render("OPERADOR");
    expect(view.querySelector("input.search-input")).not.toBeNull();
    expect(view.querySelector("app-filter-panel app-period-filter")).not.toBeNull();
  });
});
