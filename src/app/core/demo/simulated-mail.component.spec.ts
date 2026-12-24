import { TestBed, fakeAsync, tick } from "@angular/core/testing";
import { Router } from "@angular/router";
import { SimulatedMailComponent } from "./simulated-mail.component";
import { simulatedMail } from "./simulated-mail.service";

describe("SimulatedMailComponent", () => {
  it("copies the displayed password and clears the copied state after two seconds", fakeAsync(() => {
    TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: {} }] });
    const component = TestBed.runInInjectionContext(() => new SimulatedMailComponent());
    const copy = spyOn(navigator.clipboard, "writeText").and.resolveTo();
    void component.copy("temporary");
    tick();
    expect(copy).toHaveBeenCalledWith("temporary");
    expect(component.copied()).toBeTrue();
    tick(2000);
    expect(component.copied()).toBeFalse();
  }));

  it("closes and navigates using the recovery token", () => {
    const router = jasmine.createSpyObj<Router>("Router", ["navigate"]);
    TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: router }] });
    const component = TestBed.runInInjectionContext(() => new SimulatedMailComponent());
    simulatedMail.set({ email: "ana@example.com", subject: "Redefinição", token: "secret" });
    component.open("secret");
    expect(simulatedMail()).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(["/reset-password"], { queryParams: { token: "secret" } });
  });
});
