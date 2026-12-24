import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ActivatedRoute, provideRouter } from "@angular/router";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { signal } from "@angular/core";
import { of } from "rxjs";
import { UserFormComponent } from "./user-form.component";
import { User, UserService } from "../../../core/services/user.service";
import { AuthService } from "../../../core/services/auth.service";

describe("UserFormComponent password field", () => {
  let fixture: ComponentFixture<UserFormComponent>;
  let userService: jasmine.SpyObj<UserService>;

  const admin: User = { id: 1, name: "Admin", email: "admin@test.com", role: "ADMIN", canReversePayments: false, active: true };
  const operator: User = { id: 2, name: "Operador", email: "op@test.com", role: "OPERADOR", canReversePayments: false, active: true };

  const render = async (paramId: string | null, loggedUser: User, edited?: User) => {
    userService = jasmine.createSpyObj("UserService", ["findById", "create", "update", "changePassword"]);
    if (edited) {
      userService.findById.and.returnValue(of({ ...edited }));
    }

    await TestBed.configureTestingModule({
      imports: [UserFormComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: UserService, useValue: userService },
        {
          provide: AuthService,
          useValue: { currentUser: signal(loggedUser), isAdmin: signal(loggedUser.role === "ADMIN") },
        },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => paramId } } } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(UserFormComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;

  it("offers temporary password information when creating a user", async () => {
    await render(null, admin);

    expect(element().querySelector("input#password")).toBeNull();
    expect(element().textContent).toContain("Uma senha temporária será enviada por e-mail.");
    expect(element().querySelector("input#email")?.getAttribute("autocomplete")).toBe("email");
    expect(element().querySelector(".password-locked")).toBeNull();
  });

  it("offers no password field to a user editing their own account and points to the profile screen", async () => {
    await render("2", operator, operator);

    expect(element().querySelector("#password")).toBeNull();
    const link = element().querySelector(".password-locked a") as HTMLAnchorElement;
    expect(link.textContent?.trim()).toBe("Meu perfil");
    expect(link.getAttribute("href")).toBe("/myprofile");
  });

  it("offers no password field to an admin editing their own account", async () => {
    await render("1", admin, admin);

    expect(element().querySelector("#password")).toBeNull();
    expect(element().querySelector(".password-locked a")?.getAttribute("href")).toBe("/myprofile");
  });

  it("says the password belongs to the user when an admin edits another user", async () => {
    await render("2", admin, operator);

    expect(element().querySelector("#password")).toBeNull();
    expect(element().querySelector(".password-locked a")).toBeNull();
    expect(element().querySelector(".password-locked")?.textContent).toContain(
      "A gestão de senha é exclusiva do usuário.",
    );
  });

  it("never changes a password through the admin endpoint from this screen", async () => {
    await render("1", admin, admin);

    expect(userService.changePassword).not.toHaveBeenCalled();
  });
});
