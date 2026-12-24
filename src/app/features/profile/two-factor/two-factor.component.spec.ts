import { TestBed } from "@angular/core/testing";
import { AuthService } from "@core/services/auth.service";
import { MessageService } from "primeng/api";
import { of, throwError } from "rxjs";
import { TwoFactorComponent } from "./two-factor.component";

describe("TwoFactorComponent", () => {
  let component: TwoFactorComponent;
  let auth: jasmine.SpyObj<AuthService>;

  beforeEach(() => {
    auth = jasmine.createSpyObj("AuthService", ["setupTwoFactor", "enableTwoFactor", "disableTwoFactor", "logoutLocally"]);
    TestBed.configureTestingModule({ imports: [TwoFactorComponent], providers: [
      { provide: AuthService, useValue: auth },
      { provide: MessageService, useValue: jasmine.createSpyObj("MessageService", ["add"]) },
    ] });
    component = TestBed.createComponent(TwoFactorComponent).componentInstance;
  });

  it("generates the QR code from the setup URI", async () => {
    auth.setupTwoFactor.and.returnValue(of({ secret: "JBSWY3DPEHPK3PXP", otpauthUri: "otpauth://totp/SuaOficina?secret=JBSWY3DPEHPK3PXP" }));
    component.open();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(component.step()).toBe("setup");
    expect(component.secret()).toBe("JBSWY3DPEHPK3PXP");
    expect(component.qr()).toMatch(/^data:image\/png/);
    component.close();
    expect(component.secret()).toBe("");
  });

  it("requires acknowledgement before removing recovery codes", () => {
    component.step.set("verify");
    component.code.setValue("123456");
    auth.enableTwoFactor.and.returnValue(of({ recoveryCodes: ["ABCDE-FGHIJ"] }));
    component.submit();
    expect(component.step()).toBe("recovery");
    component.close();
    expect(component.recoveryCodes()).toEqual(["ABCDE-FGHIJ"]);
    component.saved.setValue(true);
    component.close();
    expect(component.recoveryCodes()).toEqual([]);
    expect(component.step()).toBeNull();
  });

  it("logs out after successful disabling", () => {
    component.enabled = true;
    component.open();
    component.code.setValue("ABCDE-FGHIJ");
    component.password.setValue("password");
    auth.disableTwoFactor.and.returnValue(of(undefined));
    component.submit();
    expect(auth.disableTwoFactor).toHaveBeenCalledWith("password", "ABCDE-FGHIJ");
    expect(auth.logoutLocally).toHaveBeenCalled();
  });

  it("shows API errors without closing the dialog", () => {
    component.step.set("verify");
    component.code.setValue("000000");
    auth.enableTwoFactor.and.returnValue(throwError(() => ({ error: { message: "Código inválido" } })));
    component.submit();
    expect(component.error()).toBe("Código inválido");
    expect(component.step()).toBe("verify");
  });
});
