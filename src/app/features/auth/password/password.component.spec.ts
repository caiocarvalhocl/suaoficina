import { TestBed, fakeAsync, tick } from "@angular/core/testing";
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from "@angular/router";
import { MessageService } from "primeng/api";
import { of, throwError } from "rxjs";
import { AuthService, AuthResponse } from "@core/services/auth.service";
import { ForgotPasswordComponent } from "./forgot-password.component";
import { ResetPasswordComponent } from "./reset-password.component";
import { ChangePasswordComponent } from "./change-password.component";

describe("Password recovery screens", () => {
  let auth: jasmine.SpyObj<AuthService>;
  let router: jasmine.SpyObj<Router>;
  const session: AuthResponse = {
    token: "new-token", type: "Bearer", expiresIn: 3600,
    mustChangePassword: false,
    user: { id: 1, name: "Ana", email: "ana@example.com", role: "ADMIN", canReversePayments: false, active: true },
  };

  beforeEach(() => {
    auth = jasmine.createSpyObj<AuthService>("AuthService", ["forgotPassword", "resetPassword", "changePassword", "currentUser"]);
    auth.currentUser.and.returnValue(session.user);
    router = jasmine.createSpyObj<Router>("Router", ["navigate"]);
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({ token: "secret" }) } } },
        MessageService,
      ],
    });
  });

  it("sends instructions and waits sixty seconds before resending", fakeAsync(() => {
    auth.forgotPassword.and.returnValue(of({ message: "sent" }));
    const component = TestBed.runInInjectionContext(() => new ForgotPasswordComponent());
    component.email.setValue("ana@example.com");
    component.send();
    expect(component.sent()).toBeTrue();
    expect(component.remaining()).toBe(60);
    component.send();
    expect(auth.forgotPassword).toHaveBeenCalledTimes(1);
    tick(60000);
    expect(component.remaining()).toBe(0);
    component.useAnotherEmail();
    expect(component.email.value).toBe("");
  }));

  it("shows a generic recovery error", () => {
    auth.forgotPassword.and.returnValue(throwError(() => new Error("failure")));
    const component = TestBed.runInInjectionContext(() => new ForgotPasswordComponent());
    component.email.setValue("ana@example.com");
    component.send();
    expect(component.error()).toBe("Não foi possível enviar agora. Tente novamente.");
  });

  it("removes the token from the URL and resets with matching passwords", () => {
    auth.resetPassword.and.returnValue(of(undefined));
    const component = TestBed.runInInjectionContext(() => new ResetPasswordComponent());
    expect(router.navigate).toHaveBeenCalledWith(["/reset-password"], { replaceUrl: true });
    component.password.setValue("personal-password");
    expect(component.valid()).toBeFalse();
    component.confirm.setValue("personal-password");
    component.save();
    expect(auth.resetPassword).toHaveBeenCalledWith("secret", "personal-password");
    expect(component.done()).toBeTrue();
  });

  it("handles a missing recovery token", () => {
    TestBed.overrideProvider(ActivatedRoute, { useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } });
    const component = TestBed.runInInjectionContext(() => new ResetPasswordComponent());
    expect(component.invalid()).toBeTrue();
    expect(component.error()).toBe("Link inválido ou expirado.");
  });

  it("hides the reset form for an expired link", () => {
    auth.resetPassword.and.returnValue(throwError(() => ({ status: 400, error: { message: "Link inválido ou expirado." } })));
    const component = TestBed.runInInjectionContext(() => new ResetPasswordComponent());
    component.password.setValue("personal-password");
    component.confirm.setValue("personal-password");
    component.save();
    expect(component.invalid()).toBeTrue();
  });

  it("rejects a new password equal to the email or current password", () => {
    const component = TestBed.runInInjectionContext(() => new ChangePasswordComponent());
    component.current.setValue("temporary-password");
    component.password.setValue("ANA@EXAMPLE.COM");
    component.confirm.setValue(component.password.value);
    expect(component.valid()).toBeFalse();
    component.password.setValue("temporary-password");
    component.confirm.setValue(component.password.value);
    expect(component.valid()).toBeFalse();
  });

  it("changes the temporary password and enters the dashboard", () => {
    auth.changePassword.and.returnValue(of(session));
    const component = TestBed.runInInjectionContext(() => new ChangePasswordComponent());
    component.current.setValue("temporary");
    component.password.setValue("personal-password");
    component.confirm.setValue("personal-password");
    component.save();
    expect(auth.changePassword).toHaveBeenCalledWith("temporary", "personal-password");
    expect(router.navigate).toHaveBeenCalledWith(["/dashboard"]);
  });
});

describe("Password screen layout", () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { currentUser: () => null } },
        provideRouter([]),
        MessageService,
      ],
    });
  });

  const screens = [
    { component: ForgotPasswordComponent, heading: "Esqueci minha senha" },
    { component: ResetPasswordComponent, heading: "Criar nova senha" },
    { component: ChangePasswordComponent, heading: "Troque sua senha" },
  ];

  for (const screen of screens) {
    it(`renders the shared auth shell for ${screen.heading}`, () => {
      const fixture = TestBed.createComponent<ForgotPasswordComponent | ResetPasswordComponent | ChangePasswordComponent>(screen.component);
      fixture.detectChanges();
      const element = fixture.nativeElement as HTMLElement;
      expect(element.querySelector("app-auth-shell .login-brand img")?.getAttribute("src")).toBe("assets/images/login.webp");
      expect(element.querySelector("app-auth-shell main.login-panel .login-card h1")?.textContent).toBe(screen.heading);
    });
  }
});
