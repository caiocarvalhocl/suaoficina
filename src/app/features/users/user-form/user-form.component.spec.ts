import {
  ComponentFixture,
  TestBed,
  fakeAsync,
  tick,
} from "@angular/core/testing";
import { UserFormComponent } from "./user-form.component";
import { UserService } from "../../../core/services/user.service";
import { AuthService, UserRole } from "../../../core/services/auth.service";
import { MessageService } from "primeng/api";
import { ActivatedRoute, Router } from "@angular/router";
import { of, throwError } from "rxjs";
import { NO_ERRORS_SCHEMA, signal } from "@angular/core";
import { HttpErrorResponse } from "@angular/common/http";

describe("UserFormComponent", () => {
  let component: UserFormComponent;
  let fixture: ComponentFixture<UserFormComponent>;
  let userService: jasmine.SpyObj<UserService>;
  let messageService: jasmine.SpyObj<MessageService>;
  let router: jasmine.SpyObj<Router>;
  let authServiceMock: { currentUser: jasmine.Spy; isAdmin: ReturnType<typeof signal<boolean>>; isAuthenticated: ReturnType<typeof signal<boolean>> };

  const adminUser = {
    id: 1,
    name: "Admin",
    email: "admin@test.com",
    role: "ADMIN" as UserRole,
    canReversePayments: false,
    active: true,
  };

  function setup(paramId: string | null = null, loggedUser = adminUser) {
    authServiceMock = {
      currentUser: jasmine.createSpy("currentUser").and.returnValue(loggedUser),
      isAdmin: signal(loggedUser.role === "ADMIN"),
      isAuthenticated: signal(true),
    };

    TestBed.overrideProvider(ActivatedRoute, {
      useValue: { snapshot: { paramMap: { get: () => paramId } } },
    });
    TestBed.overrideProvider(AuthService, { useValue: authServiceMock });

    fixture = TestBed.createComponent(UserFormComponent);
    component = fixture.componentInstance;
  }

  beforeEach(async () => {
    userService = jasmine.createSpyObj("UserService", [
      "findById",
      "create",
      "update",
    ]);
    messageService = jasmine.createSpyObj("MessageService", ["add"]);
    router = jasmine.createSpyObj("Router", ["navigate"]);

    await TestBed.configureTestingModule({
      imports: [UserFormComponent],
      providers: [
        { provide: UserService, useValue: userService },
        { provide: AuthService, useValue: {} },
        { provide: MessageService, useValue: messageService },
        { provide: Router, useValue: router },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => null } } },
        },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
  });

  describe("create mode (Admin)", () => {
    beforeEach(() => setup(null, adminUser));

    it("should create", () => {
      expect(component).toBeTruthy();
    });

    it("shows the reversal checkbox only for operators", () => {
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelector('p-checkbox[name="canReversePayments"]')).not.toBeNull();
      expect(component.user.canReversePayments).toBeFalse();
      component.user.canReversePayments = true;
      component.user.role = "MECANICO";
      component.onRoleChange();
      expect(component.user.canReversePayments).toBeFalse();
      fixture.detectChanges();
      expect(root.querySelector('p-checkbox[name="canReversePayments"]')).toBeNull();
    });

    it("validates and clears commission when changing the role", () => {
      fixture.detectChanges();
      component.user.role = "MECANICO";
      component.onRoleChange();
      fixture.detectChanges();
      expect(component.canEditCommission).toBeTrue();
      component.commission.setValue(10.125);
      expect(component.commission.invalid).toBeTrue();
      component.commission.setValue(12.50);
      expect(component.commission.valid).toBeTrue();
      component.user.role = "OPERADOR";
      component.onRoleChange();
      expect(component.commission.value).toBeNull();
      expect(component.canEditCommission).toBeFalse();
    });

    it("should not be editing", () => {
      component.ngOnInit();
      expect(component.isEditing()).toBeFalse();
    });


    it("submits the commission percentage for a mechanic", fakeAsync(() => {
      component.ngOnInit();
      component.user = { name: "Marcos", email: "marcos@test.com", role: "MECANICO", canReversePayments: false };
      component.commission.setValue(12.5);
      userService.create.and.returnValue(of({ user: component.user, emailSent: true }));
      component.onSubmit();
      expect(userService.create).toHaveBeenCalledWith(jasmine.objectContaining({ commissionPercent: 12.5 }));
      tick(1500);
    }));

    it("should create user on submit", fakeAsync(() => {
      userService.create.and.returnValue(
        of({ user: { id: 2, name: "Novo", email: "n@n.com", role: "OPERADOR" as UserRole, canReversePayments: false }, emailSent: true }),
      );
      component.ngOnInit();
      component.user = {
        name: "Novo",
        email: "n@n.com",
        role: "OPERADOR",
        canReversePayments: false,
      };
      component.onSubmit();

      expect(userService.create).toHaveBeenCalled();
      tick(1500);
      expect(router.navigate).toHaveBeenCalledWith(["/users"]);
    }));

    it("should handle create error", () => {
      userService.create.and.returnValue(
        throwError(() => ({ error: { message: "Email duplicado" } })),
      );
      component.ngOnInit();
      component.user = {
        name: "Novo",
        email: "n@n.com",
        role: "OPERADOR",
        canReversePayments: false,
      };
      component.onSubmit();
      expect(component.saving()).toBeFalse();
    });
  });

  describe("edit mode (Admin editing another user)", () => {
    beforeEach(() => {
      userService.findById.and.returnValue(
        of({
          id: 2,
          name: "Operador",
          email: "op@test.com",
          role: "OPERADOR" as UserRole,
          canReversePayments: false,
          active: true,
        }),
      );
      setup("2", adminUser);
    });

    it("should be editing", () => {
      component.ngOnInit();
      expect(component.isEditing()).toBeTrue();
    });

    it("should load user", () => {
      component.ngOnInit();
      expect(userService.findById).toHaveBeenCalledWith(2);
    });

    it("should allow editing role", () => {
      component.ngOnInit();
      expect(component.canEditRole()).toBeTrue();
    });


    it("should not be editing the own account", () => {
      component.ngOnInit();
      expect(component.isEditingSelf()).toBeFalse();
    });

    it("should not be editing the own account", () => {
      component.ngOnInit();
      expect(component.isEditingSelf()).toBeFalse();
    });
  });

  describe("role options", () => {
    it("should offer the mechanic role together with the other roles", () => {
      setup(null, adminUser);
      expect(component.roles.map((role) => role.value)).toEqual([
        "ADMIN",
        "OPERADOR",
        "MECANICO",
      ]);
    });
  });

  describe("Operador access control", () => {
    const operadorUser = {
      id: 5,
      name: "Op",
      email: "op@test.com",
      role: "OPERADOR" as UserRole,
      canReversePayments: false,
      active: true,
    };

    it("should redirect if Operador tries to edit another user", () => {
      setup("99", operadorUser);
      component.ngOnInit();
      expect(router.navigate).toHaveBeenCalledWith(["/dashboard"]);
    });

    it("should redirect a mechanic who tries to edit another user", () => {
      setup("99", { ...operadorUser, role: "MECANICO" as UserRole });
      component.ngOnInit();
      expect(router.navigate).toHaveBeenCalledWith(["/dashboard"]);
    });

    it("should allow Operador to edit own profile", () => {
      userService.findById.and.returnValue(of(operadorUser));
      setup("5", operadorUser);
      component.ngOnInit();
      expect(component.isEditing()).toBeTrue();
      expect(router.navigate).not.toHaveBeenCalledWith(["/dashboard"]);
    });

  });

  describe("onCancel", () => {
    it("should navigate to /users for admin", () => {
      setup(null, adminUser);
      component.ngOnInit();
      component.user = {
        id: 2,
        name: "Other",
        email: "o@o.com",
        role: "OPERADOR",
        canReversePayments: false,
      };
      component.onCancel();
      expect(router.navigate).toHaveBeenCalledWith(["/users"]);
    });
  });

  describe("field validation errors", () => {
    const validationError = (errors: Record<string, string>) =>
      new HttpErrorResponse({
        status: 400,
        error: { message: "Campos inválidos", errors },
      });

    const fieldMessages = (): string[] =>
      Array.from(fixture.nativeElement.querySelectorAll("small.text-red-500")).map(
        (element) => (element as HTMLElement).textContent?.trim() ?? "",
      );

    let toast: jasmine.Spy;

    beforeEach(async () => {
      setup(null, adminUser);
      toast = spyOn(fixture.debugElement.injector.get(MessageService), "add");
      fixture.detectChanges();
      await fixture.whenStable();
    });

    it("should show each API message below its field", () => {
      userService.create.and.returnValue(
        throwError(() =>
          validationError({
            name: "Nome deve ter entre 3 e 100 caracteres",
            email: "E-mail inválido",
          }),
        ),
      );

      component.onSubmit();
      fixture.detectChanges();

      expect(fieldMessages()).toEqual([
        "Nome deve ter entre 3 e 100 caracteres",
        "E-mail inválido",
      ]);
      expect(component.saving()).toBeFalse();
    });

    it("should list in the toast the messages of fields without a control", () => {
      userService.create.and.returnValue(
        throwError(() =>
          validationError({
            email: "E-mail inválido",
            active: "Status inválido",
          }),
        ),
      );

      component.onSubmit();
      fixture.detectChanges();

      expect(fieldMessages()).toEqual(["E-mail inválido"]);
      expect(toast).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: "error", detail: "Status inválido" }),
      );
    });

    it("should keep the generic message when the response has no errors map", () => {
      userService.create.and.returnValue(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 400,
              error: { message: "E-mail já cadastrado" },
            }),
        ),
      );

      component.onSubmit();
      fixture.detectChanges();

      expect(fieldMessages()).toEqual([]);
      expect(toast).toHaveBeenCalledWith(
        jasmine.objectContaining({ detail: "E-mail já cadastrado" }),
      );
    });
  });
});
