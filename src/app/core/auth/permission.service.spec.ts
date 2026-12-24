import { TestBed } from "@angular/core/testing";
import { WritableSignal, signal } from "@angular/core";
import { AuthService, User } from "../services/auth.service";
import { PermissionService } from "./permission.service";
import { demoUser } from "./permission.testing";

describe("PermissionService", () => {
  let currentUser: WritableSignal<User | null>;
  let service: PermissionService;

  beforeEach(() => {
    currentUser = signal<User | null>(demoUser("MECANICO", 7));
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: { currentUser } }],
    });
    service = TestBed.inject(PermissionService);
  });

  it("restricts security and audit management to admins", () => {
    for (const role of ["MECANICO", "OPERADOR", "ADMIN"] as const) {
      currentUser.set(demoUser(role));
      const allowed = role === "ADMIN";
      expect(service.can().manageTwoFactor).toBe(allowed);
      expect(service.can().viewAudit).toBe(allowed);
      expect(service.can().manageFiscalDocuments).toBe(allowed);
      expect(service.can().resetTwoFactor).toBe(allowed);
    }
  });

  it("follows the role of the logged user", () => {
    expect(service.role()).toBe("MECANICO");
    expect(service.can().manageOrders).toBeFalse();

    currentUser.set(demoUser("OPERADOR"));
    expect(service.role()).toBe("OPERADOR");
    expect(service.can().manageOrders).toBeTrue();
  });

  it("reacts to a change in the operator reversal permission", () => {
    currentUser.set(demoUser("OPERADOR"));
    expect(service.can().requestPaymentReversal).toBeTrue();
    expect(service.can().reversePaymentsDirectly).toBeFalse();
    currentUser.set({ ...demoUser("OPERADOR"), canReversePayments: true });
    expect(service.can().reversePaymentsDirectly).toBeTrue();
    expect(service.can().requestPaymentReversal).toBeFalse();
    expect(service.can().decidePaymentReversal).toBeFalse();
    currentUser.set(demoUser("ADMIN"));
    expect(service.can().decidePaymentReversal).toBeTrue();
  });

  it("has no permission and no role when nobody is logged in", () => {
    currentUser.set(null);
    expect(service.role()).toBeNull();
    expect(service.can().editRegistry).toBeFalse();
  });

  it("recognises the responsible mechanic of an order", () => {
    expect(service.isResponsibleFor({ responsibleId: 7 })).toBeTrue();
    expect(service.isResponsibleFor({ responsibleId: 8 })).toBeFalse();
    expect(service.isResponsibleFor({ responsibleId: null })).toBeFalse();
    expect(service.isResponsibleFor({})).toBeFalse();
  });

  it("is never the responsible when nobody is logged in", () => {
    currentUser.set(null);
    expect(service.isResponsibleFor({ responsibleId: 7 })).toBeFalse();
  });

  it("lets a mechanic change only the orders they are responsible for", () => {
    expect(service.canChangeOrder({ responsibleId: 7 })).toBeTrue();
    expect(service.canChangeOrder({ responsibleId: 8 })).toBeFalse();
    expect(service.canChangeOrder({ responsibleId: null })).toBeFalse();
  });

  it("lets admins and operators change any order", () => {
    currentUser.set(demoUser("ADMIN"));
    expect(service.canChangeOrder({ responsibleId: null })).toBeTrue();
    currentUser.set(demoUser("OPERADOR"));
    expect(service.canChangeOrder({ responsibleId: 99 })).toBeTrue();
  });
});
